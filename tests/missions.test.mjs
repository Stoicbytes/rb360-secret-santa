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
  for (const u of users) assert.equal((await db.as(u.uid, 'select mark_ready() as d'))[0].d, false, 'no automatic draw');
  await db.as(deva.uid, 'select admin_run_draw()'); // Deva starts the event
  await db.pg.query('update events set leaderboard_visible = true'); // hidden by default; most tests need it
  const pairs = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  const byId = Object.fromEntries(users.map((u) => [u.member, u]));
  const santaOf = (u) => byId[pairs.find((p) => p.recipient_id === u.member).giver_id];
  const recipientOf = (u) => byId[pairs.find((p) => p.giver_id === u.member).recipient_id];
  const missions = (u) => db.as(u.uid, 'select * from get_my_missions()');
  return { db, deva, users, santaOf, recipientOf, missions };
}

test('mission flow: Santa gives a task, the recipient sees it, Santa marks it completed', async () => {
  const { db, users, santaOf, recipientOf, missions } = await drawn();
  const r = users[0];
  const s = santaOf(r);
  assert.equal(recipientOf(s), r);

  const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', ['  Sing me a song 🎤  ']);
  const [mine] = await missions(r);
  assert.deepEqual([mine.id, mine.role, mine.status, mine.body], [id, 'receiver', 'assigned', 'Sing me a song 🎤']);
  const [his] = await missions(s);
  assert.deepEqual([his.id, his.role, his.status], [id, 'santa', 'assigned']);

  await fails(db.as(r.uid, 'select complete_mission($1)', [id]), /MISSION_NOT_FOUND/);
  await db.as(s.uid, 'select complete_mission($1)', [id]);
  assert.equal((await missions(r))[0].status, 'completed');
  assert.equal((await missions(s))[0].status, 'completed');
  await fails(db.as(s.uid, 'select complete_mission($1)', [id]), /MISSION_BAD_STATE/);
  await fails(db.as(s.uid, 'select cancel_mission($1)', [id]), /MISSION_BAD_STATE/);
});

test('Santa can give any number of tasks', async () => {
  const { db, users, santaOf, missions } = await drawn();
  const r = users[1];
  const s = santaOf(r);
  const give = (t) => db.as(s.uid, 'select give_mission($1) as id', [t]).then((x) => x[0].id);

  await fails(give('   '), /MISSION_TEXT/);
  await fails(give('x'.repeat(501)), /MISSION_TEXT/);
  await give('x'.repeat(500)); // the longest allowed
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await give(`Task ${i}`));
  await db.as(s.uid, 'select cancel_mission($1)', [ids[0]]);
  for (const id of ids.slice(1, 4)) await db.as(s.uid, 'select complete_mission($1)', [id]);
  assert.equal((await missions(r)).filter((m) => m.status === 'completed').length, 3);
  assert.equal((await missions(r)).filter((m) => m.status === 'cancelled').length, 1);
  assert.equal((await missions(r)).filter((m) => m.status === 'assigned').length, 3, '2 left over plus the long one');
});

test('the receiver can ask for a change; Santa replaces it and loses a point', async () => {
  const { db, users, santaOf, missions } = await drawn();
  const r = users[6];
  const s = santaOf(r);
  const stranger = users.find((u) => u !== r && u !== s);
  const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', ['Eat a lemon']);

  await fails(db.as(s.uid, 'select request_mission_change($1)', [id]), /MISSION_NOT_FOUND/);
  await fails(db.as(stranger.uid, 'select request_mission_change($1)', [id]), /MISSION_NOT_FOUND/);
  await fails(db.as(s.uid, 'select change_mission($1, $2)', [id, 'Sing']), /MISSION_BAD_STATE/);
  await db.as(r.uid, 'select request_mission_change($1)', [id]);
  assert.equal((await missions(s))[0].status, 'change_requested');
  await fails(db.as(r.uid, 'select request_mission_change($1)', [id]), /MISSION_BAD_STATE/);
  await fails(db.as(s.uid, 'select cancel_mission($1)', [id]), /MISSION_BAD_STATE/); // no dodging the penalty
  await fails(db.as(r.uid, 'select change_mission($1, $2)', [id, 'Sing']), /MISSION_NOT_FOUND/);
  await fails(db.as(s.uid, 'select change_mission($1, $2)', [id, '  ']), /MISSION_TEXT/);

  const [{ id: fresh }] = await db.as(s.uid, 'select change_mission($1, $2) as id', [id, 'Sing a carol']);
  const all = await missions(r);
  assert.equal(all.find((m) => m.id === id).status, 'changed');
  const [now] = all.filter((m) => m.id === fresh);
  assert.deepEqual([now.status, now.body], ['assigned', 'Sing a carol']);
  await db.as(s.uid, 'select complete_mission($1)', [fresh]);

  const [mine] = await db.as(devaOf(users).uid, 'select * from admin_scores() where member_id = $1', [r.member]);
  assert.deepEqual([mine.completed, mine.passed], [1, 1]);
});
const devaOf = (users) => users.find((u) => u.name === 'Deva');

test('the recipient cannot give, complete or cancel tasks', async () => {
  const { db, users, santaOf } = await drawn();
  const r = users[2];
  const s = santaOf(r);
  const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', ['Wave at me']);
  await fails(db.as(r.uid, 'select cancel_mission($1)', [id]), /MISSION_NOT_FOUND/);
  await fails(db.as(r.uid, 'select complete_mission($1)', [id]), /MISSION_NOT_FOUND/);
  // r's own recipient is someone else, so r giving a task creates one for that person, not for s.
  const [{ id: other }] = await db.as(r.uid, 'select give_mission($1) as id', ['Hello']);
  await fails(db.as(s.uid, 'select complete_mission($1)', [other]), /MISSION_NOT_FOUND/);
});

test('missions never reveal who the Santa is, and nobody else can see or touch them', async () => {
  const { db, deva, users, santaOf, missions } = await drawn();
  const r = users[3];
  const s = santaOf(r);
  const bystander = users.find((u) => u !== r && u !== s && u !== deva);
  const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', ['Secret handshake']);

  const row = (await missions(r))[0];
  assert.deepEqual(Object.keys(row).sort(), ['body', 'created_at', 'id', 'role', 'status', 'updated_at']);
  assert.equal((await missions(bystander)).length, 0);
  assert.equal((await missions(deva)).length, deva === s ? 1 : 0, 'the admin sees nothing unless he is a party');
  await fails(db.as(bystander.uid, 'select complete_mission($1)', [id]), /MISSION_NOT_FOUND/);
  await fails(db.as(bystander.uid, 'select cancel_mission($1)', [id]), /MISSION_NOT_FOUND/);
  for (const u of [r, s, deva, bystander]) await fails(db.as(u.uid, 'select * from missions'), /permission denied/);
  await fails(db.as(null, 'select * from get_my_missions()'), /permission denied/);
  await fails(db.as(null, `select give_mission('hi')`), /permission denied/);
  await fails(db.as(r.uid, `update missions set status = 'completed'`), /permission denied/);
});

test('before the draw there are no missions', async () => {
  const db = await createDb();
  const deva = await db.signUp('d@t.test', await db.adminToken());
  await fails(db.as(deva, `select give_mission('hi')`), /NO_ASSIGNMENT/);
});

test('the reveal stays locked, even for the admin, until its time; opening is permanent', async () => {
  const { db, deva, users, santaOf, missions } = await drawn();
  const [info] = await db.as(users[0].uid, 'select * from reveal_info()');
  assert.equal(info.is_open, false);
  assert.equal(new Date(info.reveal_at).toISOString(), '2026-12-30T18:30:00.000Z', '31 Dec 00:00 India time');
  for (const u of [deva, users[0]]) await fails(db.as(u.uid, 'select * from get_reveal()'), /REVEAL_LOCKED/);
  await fails(db.as(users[0].uid, 'select admin_set_reveal_at(now())'), /NOT_ADMIN/);

  // one completed mission to count on the leaderboard
  const r = users[4];
  const s = santaOf(r);
  const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', ['Compliment me']);
  await db.as(s.uid, 'select complete_mission($1)', [id]);

  await db.as(deva.uid, 'select admin_set_reveal_at(now())');
  await fails(db.as(deva.uid, `select admin_set_reveal_at(now() + interval '1 day')`), /REVEAL_ALREADY_OPEN/);
  const owner = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  for (const u of users) {
    const rev = await db.as(u.uid, 'select * from get_reveal()');
    assert.equal(rev.length, 12);
    assert.equal(new Set(rev.map((x) => x.recipient_name)).size, 12);
    assert.ok(rev.every((x) => x.giver_name !== x.recipient_name));
    assert.ok(rev.every((x) => !('completed' in x)), 'the reveal carries places, never scores');
    assert.equal(rev.find((x) => x.giver_name === s.name).place, 1, 'the only Santa with a point is first');
    assert.equal((await db.as(u.uid, 'select * from get_leaderboard()'))[0].member_name, r.name, 'the board ranks the person who did the task');
    assert.deepEqual(rev.map((x) => x.place).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  }
  assert.equal(owner.length, 12);
  await fails(db.as(s.uid, `select give_mission('late')`), /MISSIONS_CLOSED/);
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
  await db.as(r.uid, 'select give_mission($1)', ['Hum a tune']);
  await db.as(deva.uid, 'select admin_set_reveal_at(now())');
  await db.as(r.uid, `select post_gift('hi', null)`);
  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  assert.equal((await db.pg.query('select * from missions')).rows.length, 0);
  assert.equal((await db.pg.query('select * from gift_posts')).rows.length, 0);
  assert.ok(santaOf);
});

test('nothing starts by itself; the leaderboard needs a started event', async () => {
  const db = await createDb();
  const deva = await db.signUp('d@t.test', await db.adminToken());
  assert.equal((await db.pg.query('select auto_draw from events')).rows[0].auto_draw, false);
  await fails(db.as(deva, 'select * from get_leaderboard()'), /EVENT_NOT_STARTED/);
  await fails(db.as(null, 'select * from get_leaderboard()'), /permission denied/);
});

test('leaderboard: names in rank order, never a number; only the admin can read scores', async () => {
  const { db, deva, users, santaOf, missions } = await drawn();
  const complete = async (r, text) => {
    const s = santaOf(r);
    const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', [text]);
    await db.as(s.uid, 'select complete_mission($1)', [id]);
    return s;
  };
  const board = (u) => db.as(u.uid, 'select * from get_leaderboard()');

  let rows = await board(users[0]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['changes', 'completed', 'given', 'member_character', 'member_name', 'place', 'score']);
  assert.ok(rows.every((r) => r.given === null && r.completed === 0 && r.score === 0), 'players never get the number given');
  const alpha = [...users].map((u) => u.name).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  assert.deepEqual(rows.map((r) => r.member_name), alpha, 'all tied at zero: alphabetical, which says nothing');

  // two recipients each confirm tasks; one Santa gets two points, another gets one.
  // r1's Santa is not alphabetically first, so a live board would visibly change.
  const others = users.filter((u) => u !== deva);
  const r1 = others.find((u) => u.name !== alpha[0]);
  const r2 = others.find((u) => u !== r1);
  const r3 = null;
  const first = await complete(r1, 'one');
  const again = await db.as(first.uid, 'select give_mission($1) as id', ['two']).then(async ([{ id }]) => {
    await db.as(first.uid, 'select complete_mission($1)', [id]);
    return first;
  });
  assert.equal(again, first);
  const second = await complete(r2, 'three');

  // The board is live: it moves the moment a task is completed.
  rows = await board(users[1]);
  assert.equal(rows[0].member_name, r1.name, 'the person who completed the most tasks is first');
  assert.deepEqual([rows[0].given, rows[0].completed, rows[0].changes, rows[0].score], [null, 2, 0, 2]);
  assert.equal((await board(deva)).find((r) => r.member_name === r1.name).given, 2, 'the admin sees how many were assigned');
  assert.ok(rows.every((r, i) => r.place === i + 1));
  assert.equal(rows[1].member_name, r2.name);
  for (const u of users) assert.deepEqual((await board(u)).map((r) => r.member_name), rows.map((r) => r.member_name), 'everyone sees the same order');

  await fails(db.as(users[1].uid, 'select * from admin_scores()'), /NOT_ADMIN/);
  await fails(db.as(users[1].uid, 'select * from private.leaderboard(private.my_event_id(), true)'), /permission denied/);
  const scores = await db.as(deva.uid, 'select * from admin_scores()');
  const byId = Object.fromEntries(scores.map((s) => [s.member_id, s]));
  assert.equal(byId[r1.member].completed, 2);
  assert.equal(scores.reduce((n, s) => n + s.completed, 0), 3);
  void r3;
});

test('a reset restores the reveal date and sends everyone but the admin back to scratch', async () => {
  const { db, deva, users } = await drawn();
  const others = users.filter((u) => u !== deva);
  await db.as(deva.uid, 'select admin_set_reveal_at(now())');
  assert.equal((await db.as(deva.uid, 'select * from reveal_info()'))[0].is_open, true);
  await db.as(deva.uid, `select admin_reset_event('RESET')`);

  const [info] = await db.as(deva.uid, 'select * from reveal_info()');
  assert.equal(info.is_open, false);
  assert.equal(new Date(info.reveal_at).toISOString(), '2026-12-30T18:30:00.000Z');
  assert.equal((await db.pg.query('select auto_draw, draw_complete from events')).rows[0].auto_draw, false);
  await fails(db.as(deva.uid, 'select * from get_leaderboard()'), /EVENT_NOT_STARTED/);

  // The admin keeps login and wishlist; everyone else keeps only their name.
  const wl = (await db.pg.query('select member_id from wishlists')).rows;
  assert.equal(wl.length, 3);
  assert.ok(wl.every((r) => r.member_id === deva.member), "only the admin's wishlist is kept");
  assert.equal((await db.pg.query('select count(*)::int n from members')).rows[0].n, 12, 'names stay on the team');
  assert.equal((await db.pg.query('select count(*)::int n from profiles')).rows[0].n, 1, 'only the admin keeps a login');
  assert.equal((await db.pg.query('select count(*)::int n from members where ready')).rows[0].n, 0);
  for (const u of others) assert.equal((await db.as(u.uid, 'select * from members')).length, 0, 'old logins see nothing');
  const rows = await db.as(deva.uid, 'select * from admin_overview()');
  assert.ok(rows.filter((r) => r.member_id !== deva.member).every((r) => r.account === 'not_invited' && r.wishlist_count === 0));

  // and the real game can begin again
  for (const u of others) {
    const [{ admin_create_invite: t }] = await db.as(deva.uid, 'select admin_create_invite($1)', [u.member]);
    u.uid = await db.signUp(`again-${u.member}@t.test`, t);
    for (let i = 1; i <= 3; i++) await db.as(u.uid, 'insert into wishlists (member_id, title) values ($1, $2)', [u.member, `${u.name} ${i}`]);
    await db.as(u.uid, 'select mark_ready()');
  }
  await db.as(deva.uid, 'select mark_ready()');
  await db.as(deva.uid, 'select admin_run_draw()');
  assert.equal((await db.pg.query('select count(*)::int n from assignments')).rows[0].n, 12);
});

test('a reset brings back any original teammate who was removed', async () => {
  const { db, deva, users } = await drawn();
  const gone = users.find((u) => u !== deva);
  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  await db.as(deva.uid, 'select admin_remove_member($1)', [gone.member]);
  assert.equal((await db.pg.query('select count(*)::int n from members')).rows[0].n, 11);
  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  const rows = (await db.pg.query('select display_name from members order by display_name')).rows;
  assert.equal(rows.length, 12);
  assert.ok(rows.some((r) => r.display_name === gone.name), 'the removed teammate is back');
  await db.as(deva.uid, 'select admin_add_member($1)', ['Guest']);
  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  assert.equal((await db.pg.query('select count(*)::int n from members')).rows[0].n, 13, 'extra people are not touched');
});

test('the leaderboard is hidden by default and only the admin can show it', async () => {
  const { db, deva, users } = await drawn();
  await db.pg.query('update events set leaderboard_visible = false');
  const other = users.find((u) => u !== deva);
  for (const u of [deva, other]) assert.equal((await db.as(u.uid, 'select * from get_leaderboard()')).length, 0, 'nothing for anyone');
  await fails(db.as(other.uid, 'select admin_set_leaderboard_visible(true)'), /NOT_ADMIN/);
  await db.as(deva.uid, 'select admin_set_leaderboard_visible(true)');
  for (const u of [deva, other]) assert.equal((await db.as(u.uid, 'select * from get_leaderboard()')).length, 12);
  await db.as(deva.uid, 'select admin_set_leaderboard_visible(false)');
  assert.equal((await db.as(other.uid, 'select * from get_leaderboard()')).length, 0);
  assert.equal((await db.as(deva.uid, 'select * from admin_scores()')).length, 12, 'the admin keeps the scores view');
});

test('admin dashboard: co-admins, hidden peek views, and team progress', async () => {
  const { db, deva, users, santaOf, recipientOf } = await drawn();
  const r = users.find((u) => u !== deva);
  const s = santaOf(r);
  const [{ id }] = await db.as(s.uid, 'select give_mission($1) as id', ['Sing a carol']);
  await db.as(s.uid, 'select complete_mission($1)', [id]);

  // Only admins can use any of it.
  for (const q of ['admin_dashboard()', 'admin_peek_pairs()', 'admin_peek_tasks()', 'admin_set_role($1, true)']) {
    await fails(db.as(r.uid, `select * from ${q}`, q.includes('$1') ? [s.member] : []), /NOT_ADMIN/);
  }

  const stats = Object.fromEntries((await db.as(deva.uid, 'select * from admin_dashboard()')).map((x) => [x.member_id, x]));
  assert.deepEqual([stats[r.member].assigned, stats[r.member].completed, stats[r.member].santa_given].slice(0, 2), [1, 1]);
  assert.deepEqual([stats[s.member].santa_given, stats[s.member].santa_completed], [1, 1]);

  const pairs = await db.as(deva.uid, 'select * from admin_peek_pairs()');
  assert.equal(pairs.length, 12);
  assert.equal(pairs.find((p) => p.giver_name === s.name).recipient_name, recipientOf(s).name);
  const tasks = await db.as(deva.uid, 'select * from admin_peek_tasks()');
  assert.deepEqual([tasks[0].giver_name, tasks[0].recipient_name, tasks[0].body, tasks[0].status], [s.name, r.name, 'Sing a carol', 'completed']);

  // Team progress is an aggregate, for everyone, while the leaderboard is visible.
  assert.deepEqual(Object.values((await db.as(r.uid, 'select * from get_team_progress()'))[0]), [1, 1]);

  // Co-admin: promote, use, demote.
  await fails(db.as(deva.uid, 'select admin_set_role($1, true)', [deva.member]), /CANNOT_CHANGE_SELF/);
  await db.as(deva.uid, 'select admin_set_role($1, true)', [r.member]);
  assert.equal((await db.as(r.uid, 'select * from admin_overview()')).length, 12, 'the new admin has admin powers');
  await fails(db.as(deva.uid, 'select admin_set_role($1, true)', ['00000000-0000-0000-0000-000000000000']), /NOT_ADMIN|MEMBER|NOT_FOUND/);
  await db.as(r.uid, 'select admin_set_role($1, false)', [deva.member]);
  await fails(db.as(deva.uid, 'select * from admin_overview()'), /NOT_ADMIN/);
  await db.as(r.uid, 'select admin_set_role($1, true)', [deva.member]);
  await db.as(deva.uid, 'select admin_set_role($1, false)', [r.member]);
  await fails(db.as(r.uid, 'select * from admin_overview()'), /NOT_ADMIN/);
});

test('peeking needs a started event, and a person who has not joined cannot be made admin', async () => {
  const db = await createDb();
  const deva = await db.signUp('d@t.test', await db.adminToken());
  await fails(db.as(deva, 'select * from admin_peek_pairs()'), /DRAW_NOT_DONE/);
  const [{ member_id }] = await db.as(deva, `select * from admin_overview() where display_name = 'Abinaya'`);
  await fails(db.as(deva, 'select admin_set_role($1, true)', [member_id]), /NOT_JOINED/);
});
