// A real Postgres (PGlite) with just enough of Supabase's auth/storage schemas to
// run the production migration and its security policies unchanged.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

export async function createDb() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema storage;
    grant usage on schema public, auth, storage to anon, authenticated;
    create table auth.users (
      id uuid primary key default gen_random_uuid(), email text unique not null,
      encrypted_password text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets, name text, unique (bucket_id, name));
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon, authenticated;
    create function storage.foldername(name text) returns text[] language sql immutable as
      $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    -- Supabase's generous defaults, so the migration's own revokes are what is tested.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  await pg.exec(read('../supabase/migrations/0001_secret_santa.sql'));
  await pg.exec(read('../supabase/migrations/0002_missions_reveal_gifts.sql'));
  await pg.exec(read('../supabase/migrations/0003_start_leaderboard_scores.sql'));
  await pg.exec(read('../supabase/migrations/0004_daily_leaderboard.sql'));
  await pg.exec(read('../supabase/migrations/0005_santa_gives_tasks.sql'));
  await pg.exec(read('../supabase/migrations/0006_member_photos.sql'));
  await pg.exec(read('../supabase/migrations/0007_reset_from_scratch.sql'));
  await pg.exec(read('../supabase/migrations/0008_restore_team.sql'));
  await pg.exec(read('../supabase/migrations/0009_preview_and_shuffle.sql'));
  await pg.exec(read('../supabase/migrations/0010_restart_draw.sql'));
  await pg.exec(read('../supabase/migrations/0011_unlimited_tasks_changes_progress.sql'));
  await pg.exec(read('../supabase/migrations/0012_reveal_on_31_dec.sql'));
  await pg.exec(read('../supabase/migrations/0013_leaderboard_given_admin_only.sql'));
  await pg.exec(read('../supabase/migrations/0014_longer_tasks.sql'));
  await pg.exec(read('../supabase/migrations/0015_hide_leaderboard.sql'));
  await pg.exec(read('../supabase/migrations/0016_live_leaderboard.sql'));
  await pg.exec(read('../supabase/migrations/0017_leaderboard_by_receiver.sql'));
  await pg.exec(read('../supabase/migrations/0018_admin_dashboard.sql'));

  /** Run one statement as an API caller. `uid` null means signed out. */
  const as = (uid, sql, params = []) => pg.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.sub', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return (await tx.query(sql, params)).rows;
  });

  const signUp = async (email, token, hash = 'x') => (await pg.query(
    `insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3) returning id`,
    [email, hash, { invite_token: token }])).rows[0].id;

  const adminToken = async () => {
    const res = await pg.query(read('../supabase/create-admin-invite.sql'));
    return res.rows[0]?.admin_token;
  };
  return { pg, as, signUp, adminToken };
}
