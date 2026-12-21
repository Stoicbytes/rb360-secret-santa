import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './db.mjs';

const fails = (p, re) => assert.rejects(p, (e) => re.test(e.message) || assert.fail(`wrong error: ${e.message}`));

async function readyTeam() {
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
    for (let i = 1; i <= 3; i++) await db.as(u.uid, 'insert into wishlists (member_id, title) values ($1, $2)', [u.member, `${u.name} ${i}`]);
    await db.as(u.uid, 'select mark_ready()');
  }
  return { db, deva, users };
}

const pairsOf = (rows) => Object.fromEntries(rows.map((r) => [r.giver_name, r.recipient_name]));
const valid = (rows, n) => {
  assert.equal(rows.length, n);
  assert.equal(new Set(rows.map((r) => r.recipient_name)).size, n, 'everyone is somebody\'s person once');
  assert.ok(rows.every((r) => r.giver_name !== r.recipient_name), 'nobody is their own Santa');
};

test('admin previews, shuffles, and the event starts with exactly the pairs last shown', async () => {
  const { db, deva, users } = await readyTeam();
  const first = await db.as(deva.uid, 'select * from admin_shuffle_draw()');
  valid(first, 12);
  let last = first;
  let different = false;
  for (let i = 0; i < 5 && !different; i++) {
    last = await db.as(deva.uid, 'select * from admin_shuffle_draw()');
    valid(last, 12);
    different = JSON.stringify(pairsOf(last)) !== JSON.stringify(pairsOf(first));
  }
  assert.ok(different, 'shuffling gives a new draw');
  assert.equal((await db.pg.query('select count(*)::int n from assignments')).rows[0].n, 0, 'nothing is assigned yet');

  await db.as(deva.uid, 'select admin_run_draw()');
  const byId = Object.fromEntries(users.map((u) => [u.member, u.name]));
  const real = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  assert.deepEqual(Object.fromEntries(real.map((r) => [byId[r.giver_id], byId[r.recipient_id]])), pairsOf(last));
  assert.equal((await db.pg.query('select count(*)::int n from draw_draft')).rows[0].n, 0, 'the preview is cleared');
  await fails(db.as(deva.uid, 'select * from admin_shuffle_draw()'), /DRAW_ALREADY_DONE|EVENT_STARTED|ALREADY/);
});

test('only the admin can preview; nobody can read the draft; closing it discards it', async () => {
  const { db, deva, users } = await readyTeam();
  const other = users.find((u) => u !== deva);
  await fails(db.as(other.uid, 'select * from admin_shuffle_draw()'), /NOT_ADMIN/);
  await fails(db.as(other.uid, 'select admin_discard_draft()'), /NOT_ADMIN/);
  await db.as(deva.uid, 'select * from admin_shuffle_draw()');
  for (const u of [deva, other]) await fails(db.as(u.uid, 'select * from draw_draft'), /permission denied/);
  await fails(db.as(null, 'select * from admin_shuffle_draw()'), /permission denied/);
  assert.equal((await db.pg.query('select count(*)::int n from draw_draft')).rows[0].n, 12);
  await db.as(deva.uid, 'select admin_discard_draft()');
  assert.equal((await db.pg.query('select count(*)::int n from draw_draft')).rows[0].n, 0);
  await db.as(deva.uid, 'select admin_run_draw()'); // without looking: a fresh random draw
  assert.equal((await db.pg.query('select count(*)::int n from assignments')).rows[0].n, 12);
});

test('a preview is dropped when the team changes, and by a reset', async () => {
  const { db, deva, users } = await readyTeam();
  await db.as(deva.uid, 'select * from admin_shuffle_draw()');
  await db.as(deva.uid, `select admin_add_member('Guest')`);
  assert.equal((await db.pg.query('select count(*)::int n from draw_draft')).rows[0].n, 0, 'a new person invalidates it');
  await db.as(deva.uid, 'select * from admin_shuffle_draw()');
  const gone = users.find((u) => u !== deva);
  await db.as(deva.uid, 'select admin_remove_member($1)', [gone.member]);
  assert.equal((await db.pg.query('select count(*)::int n from draw_draft')).rows[0].n, 0, 'a removal invalidates it');
  await db.as(deva.uid, 'select * from admin_shuffle_draw()');
  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  assert.equal((await db.pg.query('select count(*)::int n from draw_draft')).rows[0].n, 0, 'a reset clears it');
});

test('restart: back to not-started, keeps logins and wishlists, and nobody keeps an old Santa', async () => {
  const { db, deva, users } = await readyTeam();
  const other = users.find((u) => u !== deva);
  await fails(db.as(deva.uid, 'select admin_restart_draw()'), /DRAW_NOT_DONE/);
  await db.as(deva.uid, 'select admin_run_draw()');
  const old = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  const [{ id: m }] = (await db.pg.query(
    `insert into missions (event_id, giver_id, recipient_id, body, status)
     select event_id, giver_id, recipient_id, 'x', 'assigned' from assignments limit 1 returning id`)).rows;
  assert.ok(m);

  await fails(db.as(other.uid, 'select admin_restart_draw()'), /NOT_ADMIN/);
  await db.as(deva.uid, 'select admin_restart_draw()');
  const q = async (sql) => (await db.pg.query(sql)).rows[0].n;
  assert.equal(await q('select count(*)::int n from assignments'), 0);
  assert.equal(await q('select count(*)::int n from missions'), 0);
  assert.equal(await q('select count(*)::int n from wishlists'), 36, 'wishlists are kept');
  assert.equal(await q('select count(*)::int n from profiles'), 12, 'logins are kept');
  assert.equal(await q('select count(*)::int n from members where ready'), 12, 'everyone stays ready');
  assert.equal(await q('select count(*)::int n from events where draw_complete'), 0);
  assert.equal((await db.as(other.uid, 'select * from get_my_recipient()')).length, 0);

  // Draw again, through the preview: no pair repeats.
  const same = new Set(old.map((r) => `${r.giver_id}>${r.recipient_id}`));
  const shown = await db.as(deva.uid, 'select * from admin_shuffle_draw()');
  assert.equal(shown.length, 12);
  await db.as(deva.uid, 'select admin_run_draw()');
  const fresh = (await db.pg.query('select giver_id, recipient_id from assignments')).rows;
  assert.equal(fresh.length, 12);
  assert.ok(fresh.every((r) => !same.has(`${r.giver_id}>${r.recipient_id}`)), 'nobody keeps an old Santa or person');
  assert.ok(fresh.every((r) => r.giver_id !== r.recipient_id));

  await db.as(deva.uid, `select admin_reset_event('RESET')`);
  assert.equal(await q('select count(*)::int n from draw_excluded'), 0, 'a full reset forgets the history');
});
