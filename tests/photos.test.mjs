import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './db.mjs';

const fails = (p, re) => assert.rejects(p, (e) => re.test(e.message) || assert.fail(`wrong error: ${e.message}`));

async function team() {
  const db = await createDb();
  const deva = { uid: await db.signUp('deva@t.test', await db.adminToken()) };
  const rows = await db.as(deva.uid, 'select * from admin_overview()');
  const users = [];
  for (const r of rows) {
    const u = r.display_name === 'Deva' ? deva : {};
    if (u !== deva) {
      const [{ admin_create_invite: t }] = await db.as(deva.uid, 'select admin_create_invite($1)', [r.member_id]);
      u.uid = await db.signUp(`${r.member_id}@t.test`, t);
    }
    u.member = r.member_id; u.name = r.display_name;
    users.push(u);
  }
  return { db, deva, users, others: users.filter((u) => u !== deva) };
}

test('only the admin can set photos; everyone on the team can see them', async () => {
  const { db, deva, others } = await team();
  const [a, b] = others;
  const put = (u, folder, f = 'p.jpg') => db.as(u.uid,
    `insert into storage.objects (bucket_id, name) values ('profile-photos', $1)`, [`${folder}/${f}`]);

  await put(deva, a.member);
  await put(deva, b.member);
  await fails(put(a, a.member), /row-level security/); // not even their own
  await fails(put(a, b.member, 'evil.jpg'), /row-level security/);
  await fails(put(deva, '00000000-0000-0000-0000-000000000000'), /row-level security/); // not a teammate

  const [{ admin_set_member_photo: old }] = await db.as(deva.uid, 'select admin_set_member_photo($1, $2)', [a.member, `${a.member}/p.jpg`]);
  assert.equal(old, null);
  assert.equal((await db.as(b.uid, 'select photo_path from members where id = $1', [a.member]))[0].photo_path, `${a.member}/p.jpg`);
  assert.equal((await db.as(b.uid, `select name from storage.objects where bucket_id = 'profile-photos'`)).length, 2, 'teammates can see photos');

  await fails(db.as(a.uid, 'select admin_set_member_photo($1, $2)', [a.member, `${a.member}/p.jpg`]), /NOT_ADMIN/);
  await fails(db.as(a.uid, `update members set photo_path = 'x'`), /permission denied/);
  await fails(db.as(deva.uid, 'select admin_set_member_photo($1, $2)', [a.member, `${b.member}/p.jpg`]), /check constraint/);
  await fails(db.as(deva.uid, 'select admin_set_member_photo($1, $2)', [a.member, `${a.member}/../x.jpg`]), /check constraint/);

  assert.equal((await db.as(a.uid, `delete from storage.objects where bucket_id = 'profile-photos' returning id`)).length, 0, 'players cannot delete');
  const [{ admin_set_member_photo: replaced }] = await db.as(deva.uid, 'select admin_set_member_photo($1, $2)', [a.member, '']);
  assert.equal(replaced, `${a.member}/p.jpg`, 'returns the old file so it can be deleted');
  assert.equal((await db.as(a.uid, 'select photo_path from members where id = $1', [a.member]))[0].photo_path, null);
  assert.equal((await db.as(deva.uid, `delete from storage.objects where bucket_id = 'profile-photos' returning id`)).length, 2);
  assert.equal((await db.as(null, `select name from storage.objects`).catch(() => [])).length, 0, 'signed-out users see nothing');
});
