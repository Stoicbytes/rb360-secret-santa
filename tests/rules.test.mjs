import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './db.mjs';

const fails = (p, re) => assert.rejects(p, (e) => re.test(e.message) || assert.fail(`wrong error: ${e.message}`));
const addItem = (db, u, title, extra = {}) => db.as(u.uid,
  `insert into wishlists (member_id, title, image_path) values ($1, $2, $3) returning *`,
  [extra.member ?? u.member, title, extra.image ?? null]);

async function team({ items = 3 } = {}) {
  const db = await createDb();
  // These tests cover the automatic-draw path, which is now switched off by default.
  await db.pg.query('update events set auto_draw = true');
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
    for (let i = 1; i <= items; i++) await addItem(db, u, `${u.name} gift ${i}`);
  }
  const others = users.filter((u) => u !== deva);
  const ready = (u) => db.as(u.uid, 'select mark_ready() as drawn').then((r) => r[0].drawn);
  return { db, deva, users, others, ready };
}

test('seeds the 12 named members; Deva is the only admin', async () => {
  const { db, deva, users } = await team({ items: 0 });
  assert.deepEqual(users.map((u) => u.name), ['Abinaya', 'Tharun', 'Lavanya', 'Raj Sri', 'Sarath', 'Kiruthika',
    'Saira', 'Deva', 'Mythili', 'Divya', 'Purna', 'Likitha']);
  const admins = (await db.pg.query(`select id from profiles where role = 'admin'`)).rows;
  assert.deepEqual(admins.map((a) => a.id), [deva.uid]);
});

test('accounts need a valid, unused, unexpired invite', async () => {
  const { db, deva } = await team({ items: 0 });
  await fails(db.signUp('a@x.test', undefined), /INVITE_INVALID/);
  await fails(db.signUp('b@x.test', 'nope'), /INVITE_INVALID/);
  const [{ admin_add_member: id }] = await db.as(deva.uid, `select admin_add_member('New Person')`);
  const [{ admin_create_invite: t }] = await db.as(deva.uid, 'select admin_create_invite($1)', [id]);
  assert.equal((await db.as(null, 'select * from peek_invite($1)', [t]))[0].display_name, 'New Person');
  await db.pg.query(`update member_invites set expires_at = now() - interval '1 minute'`);
  await fails(db.signUp('c@x.test', t), /INVITE_INVALID/);
  await db.pg.query(`update member_invites set expires_at = now() + interval '1 day'`);
  await db.signUp('c@x.test', t);
  await fails(db.signUp('d@x.test', t), /INVITE_INVALID/);
});

test('signed-out visitors can read nothing', async () => {
  const { db } = await team();
  for (const t of ['events', 'members', 'profiles', 'wishlists', 'assignments', 'member_invites']) {
    await fails(db.as(null, `select * from ${t}`), /permission denied/);
  }
  for (const f of ['get_me()', 'admin_overview()', 'mark_ready()', 'get_my_recipient()']) {
    await fails(db.as(null, `select * from ${f}`), /permission denied/);
  }
});

test('wishlist: max three, no duplicates, own only, locked once ready', async () => {
  const { db, others: [a, b], ready } = await team({ items: 2 });
  await fails(ready(a), /NEED_THREE_ITEMS/);
  await fails(addItem(db, a, ` ${a.name.toUpperCase()} GIFT 1 `), /wishlists_unique_title/);
  await fails(addItem(db, a, 'sneaky', { member: b.member }), /row-level security/);
  await fails(addItem(db, a, 'bad image', { image: `${b.member}/x.jpg` }), /check constraint/);
  const [item] = await addItem(db, a, 'third');
  await fails(addItem(db, a, 'fourth'), /WISHLIST_FULL/);
  assert.equal((await db.as(b.uid, `update wishlists set title = 'hacked' where id = $1 returning id`, [item.id])).length, 0);
  assert.equal((await db.as(b.uid, `delete from wishlists where id = $1 returning id`, [item.id])).length, 0);
  assert.equal((await db.as(b.uid, 'select * from wishlists where member_id = $1', [a.member])).length, 0);
  assert.equal(await ready(a), false);
  await fails(db.as(a.uid, `update wishlists set title = 'x' where id = $1`, [item.id]), /WISHLIST_LOCKED/);
  await fails(db.as(a.uid, `delete from wishlists where id = $1`, [item.id]), /WISHLIST_LOCKED/);
});

test('participants cannot promote, ready or draw by writing tables', async () => {
  const { db, others: [a] } = await team();
  await fails(db.as(a.uid, `update profiles set role = 'admin'`), /permission denied/);
  await fails(db.as(a.uid, `update members set ready = true`), /permission denied/);
  await fails(db.as(a.uid, `update events set draw_complete = true`), /permission denied/);
  await fails(db.as(a.uid, `select * from assignments`), /permission denied/);
  await fails(db.as(a.uid, `select * from member_invites`), /permission denied/);
  await fails(db.as(a.uid, `select private.run_draw(private.my_event_id())`), /permission denied/);
  for (const f of ['admin_overview()', 'admin_run_draw()', `admin_reset_event('RESET')`, `admin_add_member('x')`,
    'admin_set_auto_draw(false)', `admin_create_invite('${a.member}')`, `admin_reset_account('${a.member}')`,
    `admin_unlock_member('${a.member}')`, `admin_remove_member('${a.member}')`, `admin_rename_member('${a.member}','x')`]) {
    await fails(db.as(a.uid, `select * from ${f}`), /NOT_ADMIN/);
  }
});

test('draw runs only when the last of 12 is ready, and everything stays private', async () => {
  const { db, deva, users, ready } = await team();
  for (const u of users.slice(0, 11)) {
    assert.equal(await ready(u), false);
    assert.equal((await db.as(u.uid, 'select * from get_my_recipient()')).length, 0);
  }
  await fails(db.as(deva.uid, 'select admin_run_draw()'), /NOT_EVERYONE_READY/);
  assert.equal(await ready(users[11]), true);

  const got = new Set();
  for (const u of users) {
    const recs = await db.as(u.uid, 'select * from get_my_recipient()');
    assert.equal(recs.length, 1);
    assert.notEqual(recs[0].member_id, u.member);
    got.add(recs[0].member_id);
    const visible = await db.as(u.uid, 'select member_id from wishlists');
    assert.equal(visible.length, 6);
    assert.deepEqual(new Set(visible.map((v) => v.member_id)), new Set([u.member, recs[0].member_id]));
  }
  assert.equal(got.size, 12);
  await fails(db.as(deva.uid, 'select * from assignments'), /permission denied/);
  await fails(db.as(deva.uid, 'select admin_run_draw()'), /DRAW_ALREADY_DONE/);
  await fails(ready(users[0]), /DRAW_ALREADY_DONE/);
  await fails(db.as(deva.uid, `select admin_add_member('Late')`), /DRAW_ALREADY_DONE/);
  await fails(db.as(deva.uid, 'select admin_remove_member($1)', [users[0].member]), /DRAW_ALREADY_DONE/);
  await fails(db.as(deva.uid, 'select admin_reset_account($1)', [users[0].member]), /RESET_BLOCKED/);
});

test('images: own folder while open, recipient readable only after the draw', async () => {
  const { db, users, ready } = await team();
  const put = (u, m, f = 'a.jpg') => db.as(u.uid,
    `insert into storage.objects (bucket_id, name) values ('wishlist-images', $1)`, [`${m}/${f}`]);
  const list = (u) => db.as(u.uid, 'select name from storage.objects');
  for (const u of users) await put(u, u.member);
  await fails(put(users[0], users[1].member, 'evil.jpg'), /row-level security/);
  assert.equal((await list(users[0])).length, 1);
  await ready(users[0]);
  await fails(put(users[0], users[0].member, 'late.jpg'), /row-level security/);
  assert.equal((await db.as(users[0].uid, 'delete from storage.objects returning id')).length, 0);
  for (const u of users.slice(1)) await ready(u);
  const [r] = await db.as(users[0].uid, 'select * from get_my_recipient()');
  assert.deepEqual((await list(users[0])).map((o) => o.name).sort(),
    [`${users[0].member}/a.jpg`, `${r.member_id}/a.jpg`].sort());
});

test('Deva can add people, hold the draw, unlock, remove, reset login and reset event', async () => {
  const { db, deva, users, others, ready } = await team();
  const admin = (sql, p) => db.as(deva.uid, sql, p);
  await fails(admin(`select admin_add_member(' tharun ')`), /members_unique_name/);
  const [{ admin_add_member: extra }] = await admin(`select admin_add_member('Extra')`);
  for (const u of users) assert.equal(await ready(u), false, 'a 13th unready person blocks the draw');

  await admin('select admin_set_auto_draw(false)');
  await admin('select admin_unlock_member($1)', [others[0].member]);
  await db.as(others[0].uid, `update wishlists set description = 'changed'`);

  const [{ admin_reset_account: t }] = await admin('select admin_reset_account($1)', [others[0].member]);
  assert.equal((await db.as(others[0].uid, 'select * from members')).length, 0, 'old login sees nothing');
  others[0].uid = await db.signUp('again@t.test', t);
  assert.equal((await db.as(others[0].uid, 'select * from wishlists')).length, 3, 'wishlist survived');

  await admin('select admin_remove_member($1)', [extra]);
  await admin('select admin_remove_member($1)', [others[1].member]); // ready, with items
  await fails(admin('select admin_remove_member($1)', [deva.member]), /CANNOT_REMOVE_SELF/);
  assert.equal(await ready(others[0]), false, 'held: no automatic draw');
  await admin('select admin_run_draw()');
  assert.equal((await db.pg.query('select * from assignments')).rows.length, 11);

  await fails(admin(`select admin_reset_event('yes')`), /CONFIRMATION_REQUIRED/);
  await admin(`select admin_reset_event('RESET')`);
  assert.equal((await admin('select * from get_my_recipient()')).length, 0);
  assert.equal((await db.pg.query('select * from wishlists')).rows.length, 3, "only the admin's wishlist survives a reset");
});

test('200 draws: always a valid derangement, recipients evenly spread', async () => {
  const { db, users } = await team();
  const counts = {};
  await db.pg.query('update members set ready = true, ready_at = now()');
  const { rows: [{ id }] } = await db.pg.query('select id from events');
  for (let i = 0; i < 200; i++) {
    await db.pg.query('select private.run_draw($1)', [id]);
    const { rows } = await db.pg.query('select giver_id, recipient_id from assignments');
    assert.equal(rows.length, 12);
    assert.equal(new Set(rows.map((r) => r.recipient_id)).size, 12);
    assert.ok(rows.every((r) => r.giver_id !== r.recipient_id));
    const first = rows.find((r) => r.giver_id === users[0].member).recipient_id;
    counts[first] = (counts[first] ?? 0) + 1;
    await db.pg.exec('delete from assignments; update events set draw_complete = false, drawn_at = null');
  }
  assert.equal(Object.keys(counts).length, 11, 'first person can draw any of the other 11');
  assert.ok(Math.max(...Object.values(counts)) < 45);
});
