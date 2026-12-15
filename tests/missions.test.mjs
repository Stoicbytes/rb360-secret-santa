import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './db.mjs';

const fails = (p, re) => assert.rejects(p, (e) => re.test(e.message) || assert.fail(`wrong error: ${e.message}`));

/** A drawn team of 12. `santaOf(u)` is test-only knowledge, read straight from the table as the owner. */
async function drawn() {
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
    for (let i = 1; i <= 3; i++) {
      await db.as(u.uid, `insert into wishlists (member_id, title) values ($1, $2)`, [u.member, `${u.name} ${i}`]);
    }
  }
  for (const u of users) await db.as(u.uid, 'select mark_ready()');
  const pairs = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  const byId = Object.fromEntries(users.map((u) => [u.member, u]));
  const santaOf = (u) => byId[pairs.find((p) => p.recipient_id === u.member).giver_id];
  const recipientOf = (u) => byId[pairs.find((p) => p.giver_id === u.member).recipient_id];
  const missions = (u) => db.as(u.uid, 'select * from get_my_missions()');
  return { db, deva, users, santaOf, recipientOf, missions };
}

test('mission flow: Santa asks, recipient sets it, Santa accepts, does it, recipient confirms', async () => {
  const { db, users, santaOf, recipientOf, missions } = await drawn();
  const r = users[0];
  const s = santaOf(r);
  assert.equal(recipientOf(s), r);

  const [{ request_mission: id }] = await db.as(s.uid, 'select request_mission()');
  let [mine] = await missions(r);
  assert.deepEqual([mine.role, mine.status, mine.body], ['receiver', 'requested', null]);

  await db.as(r.uid, 'select assign_mission($1)', ['  Sing me a song 🎤  ']);
  [mine] = await missions(r);
  assert.deepEqual([mine.id, mine.status, mine.body], [id, 'assigned', 'Sing me a song 🎤'], 'the request was answered, not duplicated');
  assert.equal((await missions(r)).length, 1);

  await fails(db.as(r.uid, 'select respond_mission($1, true)', [id]), /MISSION_NOT_FOUND/);
  await fails(db.as(s.uid, 'select finish_mission($1)', [id]), /MISSION_BAD_STATE/);
  await db.as(s.uid, 'select respond_mission($1, true)', [id]);
  await fails(db.as(r.uid, 'select confirm_mission($1)', [id]), /MISSION_BAD_STATE/);
  await db.as(s.uid, 'select finish_mission($1)', [id]);
  await fails(db.as(s.uid, 'select confirm_mission($1)', [id]), /MISSION_NOT_FOUND/);
  await db.as(r.uid, 'select confirm_mission($1)', [id]);
  assert.equal((await missions(s))[0].status, 'completed');
  assert.deepEqual((await missions(s))[0].role, 'santa');
});

test('Santa can reject; only one mission is open at a time; at most 6 a day', async () => {
  const { db, users, santaOf, missions } = await drawn();
  const r = users[1];
  const s = santaOf(r);
  const assign = (t) => db.as(r.uid, 'select assign_mission($1) as id', [t]).then((x) => x[0].id);

  const a = await assign('Do a silly dance');
  await fails(assign('Another one'), /MISSION_ALREADY_OPEN/);
  await fails(db.as(s.uid, 'select request_mission()'), /MISSION_ALREADY_OPEN/);
  await db.as(s.uid, 'select respond_mission($1, false)', [a]);
  assert.equal((await missions(r))[0].status, 'rejected');
  await fails(db.as(s.uid, 'select finish_mission($1)', [a]), /MISSION_BAD_STATE/);

  await fails(assign('   '), /MISSION_TEXT/);
  await fails(assign('x'.repeat(141)), /MISSION_TEXT/);
  for (let i = 0; i < 5; i++) {
    const id = await assign(`Task ${i}`);
    await db.as(s.uid, 'select respond_mission($1, false)', [id]);
  }
  await fails(assign('One too many'), /MISSION_LIMIT/);
});

test('cancelling: Santa takes back a request, recipient takes back an unaccepted task', async () => {
  const { db, users, santaOf, missions } = await drawn();
  const r = users[2];
  const s = santaOf(r);
  const [{ request_mission: q }] = await db.as(s.uid, 'select request_mission()');
  await fails(db.as(r.uid, 'select cancel_mission($1)', [q]), /MISSION_BAD_STATE/);
  await db.as(s.uid, 'select cancel_mission($1)', [q]);
  const [{ id: a }] = await db.as(r.uid, 'select assign_mission($1) as id', ['Wave at me']);
  await fails(db.as(s.uid, 'select cancel_mission($1)', [a]), /MISSION_BAD_STATE/);
  await db.as(s.uid, 'select respond_mission($1, true)', [a]);
  await fails(db.as(r.uid, 'select cancel_mission($1)', [a]), /MISSION_BAD_STATE/);
  assert.equal((await missions(r)).filter((m) => m.status === 'cancelled').length, 1);
});

test('missions never reveal who the Santa is, and nobody else can see or touch them', async () => {
  const { db, deva, users, santaOf, missions } = await drawn();
  const r = users[3];
  const s = santaOf(r);
  const bystander = users.find((u) => u !== r && u !== s && u !== deva);
  const [{ id }] = await db.as(r.uid, 'select assign_mission($1) as id', ['Secret handshake']);

  const row = (await missions(r))[0];
  assert.deepEqual(Object.keys(row).sort(), ['body', 'created_at', 'id', 'role', 'status', 'updated_at']);
  assert.equal((await missions(bystander)).length, 0);
  assert.equal((await missions(deva)).length, deva === s ? 1 : 0, 'the admin sees nothing unless he is a party');
  await fails(db.as(bystander.uid, 'select respond_mission($1, true)', [id]), /MISSION_NOT_FOUND/);
  await fails(db.as(bystander.uid, 'select cancel_mission($1)', [id]), /MISSION_NOT_FOUND/);
  for (const u of [r, s, deva, bystander]) await fails(db.as(u.uid, 'select * from missions'), /permission denied/);
  await fails(db.as(null, 'select * from get_my_missions()'), /permission denied/);
  await fails(db.as(null, 'select request_mission()'), /permission denied/);
  await fails(db.as(r.uid, `update missions set status = 'completed'`), /permission denied/);
});

test('before the draw there are no missions', async () => {
  const db = await createDb();
  const deva = await db.signUp('d@t.test', await db.adminToken());
  await fails(db.as(deva, 'select request_mission()'), /NO_ASSIGNMENT/);
  await fails(db.as(deva, `select assign_mission('hi')`), /NO_ASSIGNMENT/);
});

test('the reveal stays locked, even for the admin, until its time; opening is permanent', async () => {
  const { db, deva, users, santaOf, missions } = await drawn();
  const [info] = await db.as(users[0].uid, 'select * from reveal_info()');
  assert.equal(info.is_open, false);
  assert.equal(new Date(info.reveal_at).toISOString(), '2026-12-23T18:30:00.000Z', '24 Dec 00:00 India time');
  for (const u of [deva, users[0]]) await fails(db.as(u.uid, 'select * from get_reveal()'), /REVEAL_LOCKED/);
  await fails(db.as(users[0].uid, 'select admin_set_reveal_at(now())'), /NOT_ADMIN/);

  // one completed mission to count on the leaderboard
  const r = users[4];
  const s = santaOf(r);
  const [{ id }] = await db.as(r.uid, 'select assign_mission($1) as id', ['Compliment me']);
  await db.as(s.uid, 'select respond_mission($1, true)', [id]);
  await db.as(s.uid, 'select finish_mission($1)', [id]);
  await db.as(r.uid, 'select confirm_mission($1)', [id]);

  await db.as(deva.uid, 'select admin_set_reveal_at(now())');
  await fails(db.as(deva.uid, `select admin_set_reveal_at(now() + interval '1 day')`), /REVEAL_ALREADY_OPEN/);
  const owner = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  for (const u of users) {
    const rev = await db.as(u.uid, 'select * from get_reveal()');
    assert.equal(rev.length, 12);
    assert.equal(new Set(rev.map((x) => x.recipient_name)).size, 12);
    assert.ok(rev.every((x) => x.giver_name !== x.recipient_name));
    assert.equal(rev.find((x) => x.giver_name === s.name).completed, 1);
    assert.equal(rev.reduce((n, x) => n + x.completed, 0), 1);
  }
  assert.equal(owner.length, 12);
  await fails(db.as(r.uid, 'select request_mission()'), /MISSIONS_CLOSED/);
  await fails(db.as(r.uid, `select assign_mission('late')`), /MISSIONS_CLOSED/);
  assert.equal((await missions(r)).length, 1);
});

test('the reveal does not open before the draw even if its date has passed', async () => {
  const db = await createDb();
  const deva = await db.signUp('d@t.test', await db.adminToken());
  await db.pg.query(`update events set reveal_at = now() - interval '1 day'`);
  assert.equal((await db.as(deva, 'select * from reveal_info()'))[0].is_open, false);
  await fails(db.as(deva, 'select * from get_reveal()'), /REVEAL_LOCKED/);
});

test('gift sharing: only after the reveal, team only, own posts only, limited', async () => {
  const { db, deva, users } = await drawn();
  const [a, b] = users;
  const post = (u, note, img = null) => db.as(u.uid, 'select post_gift($1, $2) as id', [note, img]);
  await fails(post(a, 'too early'), /REVEAL_LOCKED/);
  await fails(db.as(a.uid, `insert into storage.objects (bucket_id, name) values ('gift-photos', $1)`, [`${a.member}/x.jpg`]), /row-level security/);

  await db.as(deva.uid, 'select admin_set_reveal_at(now())');
  const [{ id }] = await post(a, '  Loved my gift! 🎁 ');
  await fails(post(a, '   '), /check constraint/);
  await fails(post(a, 'sneaky', `${b.member}/x.jpg`), /check constraint/);
  await post(a, null, `${a.member}/pic.jpg`);

  await db.as(a.uid, `insert into storage.objects (bucket_id, name) values ('gift-photos', $1)`, [`${a.member}/pic.jpg`]);
  await fails(db.as(a.uid, `insert into storage.objects (bucket_id, name) values ('gift-photos', $1)`, [`${b.member}/evil.jpg`]), /row-level security/);
  assert.equal((await db.as(b.uid, `select name from storage.objects where bucket_id = 'gift-photos'`)).length, 1, 'teammates can see it');
  await fails(db.as(null, 'select * from gift_posts'), /permission denied/);
  assert.equal((await db.as(null, `select name from storage.objects`).catch(() => [])).length, 0);

  const seen = await db.as(b.uid, 'select * from gift_posts order by created_at');
  assert.equal(seen.length, 2);
  assert.equal(seen[0].note, 'Loved my gift! 🎁');
  await fails(db.as(b.uid, 'select delete_gift_post($1)', [id]), /POST_NOT_FOUND/);
  await fails(db.as(b.uid, `insert into gift_posts (event_id, member_id, note) values ((select id from events), $1, 'x')`, [b.member]), /permission denied/);
  await fails(db.as(b.uid, `update gift_posts set note = 'hacked'`), /permission denied/);
  await db.as(a.uid, 'select delete_gift_post($1)', [id]);
  for (let i = 0; i < 4; i++) await post(a, `more ${i}`); // 1 photo post + 4 = 5, the limit
  await fails(post(a, 'sixth'), /POST_LIMIT/);
});

test('resetting the event clears missions and gift posts', async () => {
  const { db, deva, users, santaOf } = await drawn();
  const r = users[5];
  await db.as(r.uid, 'select assign_mission($1)', ['Hum a tune']);
  await db.as(deva.uid, 'select admin_set_reveal_at(now())');
  await db.as(r.uid, `select post_gift('hi', null)`);
  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  assert.equal((await db.pg.query('select * from missions')).rows.length, 0);
  assert.equal((await db.pg.query('select * from gift_posts')).rows.length, 0);
  assert.ok(santaOf);
});
