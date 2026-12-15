-- RB360 Secret Santa: full schema, security rules and draw engine.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
--
-- Trust model
--   * The browser is never trusted. Every rule below is enforced by Postgres.
--   * `assignments` and `member_invites` have RLS on, no policies and no grants,
--     so the API cannot read them. They are reached only via the functions here.
--   * Helper functions live in the `private` schema, which the API does not expose.
--     They are SECURITY DEFINER, so policies that call them never recurse.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ───────────────────────────── Tables ─────────────────────────────

-- One row per Secret Santa group. Only RB360 exists today; everything hangs off
-- event_id so more groups can be hosted later.
create table public.events (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  auto_draw     boolean not null default true,
  draw_complete boolean not null default false,
  drawn_at      timestamptz,
  created_at    timestamptz not null default now(),
  check (draw_complete = (drawn_at is not null))
);

create table public.members (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  character    smallint not null default 0 check (character between 0 and 11),
  ready        boolean not null default false,
  ready_at     timestamptz,
  created_at   timestamptz not null default now(),
  unique (event_id, id),
  check (ready = (ready_at is not null))
);
create unique index members_unique_name on public.members (event_id, lower(btrim(display_name)));

-- Links one login to one member. `role` is the only source of admin rights.
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  member_id  uuid not null unique references public.members (id) on delete cascade,
  role       text not null default 'participant' check (role in ('participant', 'admin')),
  created_at timestamptz not null default now()
);

create table public.wishlists (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null references public.members (id) on delete cascade,
  slot            smallint not null check (slot between 1 and 3),
  title           text not null check (char_length(btrim(title)) between 1 and 80),
  description     text check (char_length(description) <= 500),
  estimated_price numeric(10, 2) check (estimated_price >= 0 and estimated_price <= 1000000),
  image_path      text check (image_path like member_id::text || '/%' and image_path not like '%..%'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Three slots, each usable once: a fourth item cannot exist.
  unique (member_id, slot)
);
create unique index wishlists_unique_title on public.wishlists (member_id, lower(btrim(title)));

create table public.assignments (
  giver_id     uuid primary key,
  recipient_id uuid not null unique,
  event_id     uuid not null references public.events (id) on delete cascade,
  created_at   timestamptz not null default now(),
  check (giver_id <> recipient_id),
  -- Composite keys keep both people inside the same event.
  foreign key (event_id, giver_id)     references public.members (event_id, id),
  foreign key (event_id, recipient_id) references public.members (event_id, id)
);
create index assignments_event on public.assignments (event_id);

-- One outstanding invite per member. Only a hash of the link's token is kept.
create table public.member_invites (
  member_id  uuid primary key references public.members (id) on delete cascade,
  token_hash bytea not null unique,
  role       text not null default 'participant' check (role in ('participant', 'admin')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── Helpers ─────────────────────────────

create function private.my_member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select member_id from public.profiles where id = (select auth.uid())
$$;

create function private.my_event_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.event_id from public.members m
  join public.profiles p on p.member_id = m.id
  where p.id = (select auth.uid())
$$;

create function private.my_recipient_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select a.recipient_id from public.assignments a
  join public.profiles p on p.member_id = a.giver_id
  where p.id = (select auth.uid())
$$;

-- True while the caller may still change their own wishlist and its images.
create function private.my_wishlist_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select not m.ready and not e.draw_complete
    from public.members m
    join public.profiles p on p.member_id = m.id
    join public.events e on e.id = m.event_id
    where p.id = (select auth.uid())
  ), false)
$$;

-- Returns the caller's event id, or raises unless the caller is an admin.
create function private.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid;
begin
  select m.event_id into v_event
  from public.profiles p join public.members m on m.id = p.member_id
  where p.id = (select auth.uid()) and p.role = 'admin';
  if v_event is null then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  return v_event;
end $$;

create function private.new_invite(p_member uuid, p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.member_invites (member_id, token_hash, role, expires_at)
  values (p_member, sha256(convert_to(v_token, 'UTF8')), p_role, now() + interval '7 days')
  on conflict (member_id) do update
    set token_hash = excluded.token_hash, role = excluded.role,
        expires_at = excluded.expires_at, created_at = now();
  return v_token;
end $$;

-- ─────────────────────── Accounts: invite only ───────────────────────

-- Runs inside every sign-up. No valid invite token means no account, so the
-- public sign-up endpoint cannot be used to join uninvited.
create function private.claim_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_invite public.member_invites;
begin
  delete from public.member_invites
  where token_hash = sha256(convert_to(coalesce(new.raw_user_meta_data ->> 'invite_token', ''), 'UTF8'))
    and expires_at > now()
  returning * into v_invite;
  if v_invite.member_id is null then
    raise exception 'INVITE_INVALID';
  end if;
  insert into public.profiles (id, member_id, role)
  values (new.id, v_invite.member_id, v_invite.role);
  return new;
end $$;

create trigger claim_invite_on_signup
after insert on auth.users
for each row execute function private.claim_invite();

-- Lets the join page greet the right person before they have an account.
create function public.peek_invite(p_token text) returns table (display_name text, "character" smallint)
language sql stable security definer set search_path = '' as $$
  select m.display_name, m.character
  from public.member_invites i join public.members m on m.id = i.member_id
  where i.token_hash = sha256(convert_to(p_token, 'UTF8')) and i.expires_at > now()
$$;

-- ───────────────────────────── Wishlist rules ─────────────────────────────

create function private.guard_wishlist() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid := case when tg_op = 'DELETE' then old.member_id else new.member_id end;
  v_ready boolean;
begin
  -- The row lock serialises edits with each other and with mark_ready().
  select ready into v_ready from public.members where id = v_member for update;
  if v_ready then
    raise exception 'WISHLIST_LOCKED';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  new.title := btrim(new.title);
  new.description := nullif(btrim(new.description), '');
  if tg_op = 'INSERT' then
    select min(s) into new.slot from generate_series(1, 3) s
    where not exists (select 1 from public.wishlists w where w.member_id = v_member and w.slot = s);
    if new.slot is null then
      raise exception 'WISHLIST_FULL';
    end if;
  else
    new.id := old.id;
    new.member_id := old.member_id;
    new.slot := old.slot;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger guard_wishlist
before insert or update or delete on public.wishlists
for each row execute function private.guard_wishlist();

-- ───────────────────────────── Draw engine ─────────────────────────────

-- Builds a uniformly random derangement: shuffle everyone, reject the shuffle if
-- anyone drew themselves, repeat. About 1 in 2.7 shuffles is accepted.
-- gen_random_uuid() is cryptographically random, unlike random().
create function private.run_draw(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_done boolean;
  v_givers uuid[];
  v_recipients uuid[];
  v_count int;
begin
  -- Only one draw per event can get past this line at a time.
  select draw_complete into v_done from public.events where id = p_event for update;
  if v_done is null then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_done then raise exception 'DRAW_ALREADY_DONE'; end if;

  perform 1 from public.members where event_id = p_event order by id for update;

  select array_agg(id order by id) into v_givers from public.members where event_id = p_event;
  v_count := coalesce(cardinality(v_givers), 0);
  if v_count < 3 then raise exception 'NOT_ENOUGH_MEMBERS'; end if;

  if exists (
    select 1 from public.members m
    where m.event_id = p_event
      and (not m.ready or (select count(*) from public.wishlists w where w.member_id = m.id) <> 3)
  ) then
    raise exception 'NOT_EVERYONE_READY';
  end if;

  loop
    select array_agg(g order by gen_random_uuid()) into v_recipients from unnest(v_givers) g;
    exit when not exists (
      select 1 from generate_subscripts(v_givers, 1) i where v_givers[i] = v_recipients[i]
    );
  end loop;

  insert into public.assignments (giver_id, recipient_id, event_id)
  select v_givers[i], v_recipients[i], p_event from generate_subscripts(v_givers, 1) i;

  update public.events set draw_complete = true, drawn_at = now() where id = p_event;
end $$;

-- ───────────────────────────── Participant API ─────────────────────────────

create function public.get_me() returns table (
  member_id uuid, display_name text, "character" smallint, role text, ready boolean
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.display_name, m.character, p.role, m.ready
  from public.profiles p join public.members m on m.id = p.member_id
  where p.id = (select auth.uid())
$$;

create function public.set_my_character(p_character smallint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.members set character = p_character where id = private.my_member_id();
  if not found then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
end $$;

-- Marks the caller ready. Returns true when this completed the draw.
create function public.mark_ready() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid := private.my_member_id();
  v_event uuid := private.my_event_id();
  v_auto boolean;
  v_done boolean;
begin
  if v_member is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;

  -- Event first, member second, everywhere: two "last" people cannot both miss
  -- the draw, and lock order stays consistent.
  select auto_draw, draw_complete into v_auto, v_done from public.events where id = v_event for update;
  if v_done then raise exception 'DRAW_ALREADY_DONE'; end if;
  perform 1 from public.members where id = v_member for update;

  if (select count(*) from public.wishlists where member_id = v_member) <> 3 then
    raise exception 'NEED_THREE_ITEMS';
  end if;

  update public.members set ready = true, ready_at = now() where id = v_member and not ready;

  if v_auto
     and not exists (select 1 from public.members where event_id = v_event and not ready)
     and (select count(*) from public.members where event_id = v_event) >= 3 then
    perform private.run_draw(v_event);
    return true;
  end if;
  return false;
end $$;

-- The only way to learn an assignment: your own, after the draw.
create function public.get_my_recipient() returns table (
  member_id uuid, display_name text, "character" smallint
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.display_name, m.character
  from public.members m where m.id = private.my_recipient_id()
$$;

-- ───────────────────────────── Admin API ─────────────────────────────

-- Progress only. Never returns wishlist contents or assignments.
create function public.admin_overview() returns table (
  member_id uuid, display_name text, "character" smallint, role text,
  account text, wishlist_count int, ready boolean, invite_expires_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_event uuid := private.require_admin();
begin
  return query
  select m.id, m.display_name, m.character, coalesce(p.role, 'participant'),
    case when p.id is not null then 'joined'
         when i.expires_at > now() then 'invited'
         when i.member_id is not null then 'expired'
         else 'not_invited' end,
    (select count(*)::int from public.wishlists w where w.member_id = m.id),
    m.ready, i.expires_at
  from public.members m
  left join public.profiles p on p.member_id = m.id
  left join public.member_invites i on i.member_id = m.id
  where m.event_id = v_event
  order by m.created_at, m.display_name;
end $$;

create function private.require_open_event(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.events where id = p_event and not draw_complete for update;
  if not found then raise exception 'DRAW_ALREADY_DONE'; end if;
end $$;

create function private.require_member(p_event uuid, p_member uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members where id = p_member and event_id = p_event) then
    raise exception 'MEMBER_NOT_FOUND';
  end if;
end $$;

create function public.admin_add_member(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin(); v_id uuid; v_count int;
begin
  perform private.require_open_event(v_event);
  select count(*) into v_count from public.members where event_id = v_event;
  if v_count >= 100 then raise exception 'TOO_MANY_MEMBERS'; end if;
  insert into public.members (event_id, display_name, character)
  values (v_event, btrim(p_name), v_count % 12) returning id into v_id;
  return v_id;
end $$;

create function public.admin_rename_member(p_member uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform private.require_member(v_event, p_member);
  update public.members set display_name = btrim(p_name) where id = p_member;
end $$;

create function public.admin_remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin(); v_user uuid;
begin
  perform private.require_open_event(v_event);
  perform private.require_member(v_event, p_member);
  if p_member = private.my_member_id() then raise exception 'CANNOT_REMOVE_SELF'; end if;
  select id into v_user from public.profiles where member_id = p_member;
  delete from public.members where id = p_member;
  delete from auth.users where id = v_user;
end $$;

create function public.admin_create_invite(p_member uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform private.require_member(v_event, p_member);
  if exists (select 1 from public.profiles where member_id = p_member) then
    raise exception 'ALREADY_JOINED';
  end if;
  return private.new_invite(p_member, 'participant');
end $$;

-- For someone who lost their password and cannot get the reset email. Deletes the
-- login only; wishlist, readiness and assignment belong to the member and stay.
create function public.admin_reset_account(p_member uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin(); v_user uuid;
begin
  perform private.require_member(v_event, p_member);
  if p_member = private.my_member_id() then raise exception 'CANNOT_RESET_SELF'; end if;
  select id into v_user from public.profiles where member_id = p_member;
  if v_user is null then raise exception 'NOT_JOINED'; end if;
  -- After the draw, a fresh link would let its holder open this person's assignment.
  if (select draw_complete from public.events where id = v_event) then
    raise exception 'RESET_BLOCKED_AFTER_DRAW';
  end if;
  delete from auth.users where id = v_user;
  return private.new_invite(p_member, 'participant');
end $$;

create function public.admin_unlock_member(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform private.require_open_event(v_event);
  perform private.require_member(v_event, p_member);
  update public.members set ready = false, ready_at = null where id = p_member;
end $$;

create function public.admin_set_auto_draw(p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform private.require_open_event(v_event);
  update public.events set auto_draw = p_enabled where id = v_event;
end $$;

create function public.admin_run_draw() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.run_draw(private.require_admin());
end $$;

-- Wipes the draw and unlocks everyone. Wishlists and accounts are kept.
create function public.admin_reset_event(p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  if p_confirm is distinct from 'RESET' then raise exception 'CONFIRMATION_REQUIRED'; end if;
  perform 1 from public.events where id = v_event for update;
  delete from public.assignments where event_id = v_event;
  update public.members set ready = false, ready_at = null where event_id = v_event;
  -- Held, so a reset event never redraws by surprise.
  update public.events set draw_complete = false, drawn_at = null, auto_draw = false where id = v_event;
end $$;

-- ───────────────────────────── Row Level Security ─────────────────────────────

alter table public.events         enable row level security;
alter table public.members        enable row level security;
alter table public.profiles       enable row level security;
alter table public.wishlists      enable row level security;
alter table public.assignments    enable row level security;
alter table public.member_invites enable row level security;

-- Supabase grants new public tables to API roles by default. Start from nothing.
revoke all on public.events, public.members, public.profiles, public.wishlists,
              public.assignments, public.member_invites from anon, authenticated;

grant select on public.events, public.members, public.profiles to authenticated;
grant select, delete on public.wishlists to authenticated;
grant insert (member_id, title, description, estimated_price, image_path) on public.wishlists to authenticated;
grant update (title, description, estimated_price, image_path) on public.wishlists to authenticated;

create policy "see own event" on public.events for select to authenticated
  using (id = (select private.my_event_id()));
create policy "see own team" on public.members for select to authenticated
  using (event_id = (select private.my_event_id()));
create policy "see own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "read own or recipient wishlist" on public.wishlists for select to authenticated
  using (member_id = (select private.my_member_id()) or member_id = (select private.my_recipient_id()));
create policy "add own items" on public.wishlists for insert to authenticated
  with check (member_id = (select private.my_member_id()));
create policy "edit own items" on public.wishlists for update to authenticated
  using (member_id = (select private.my_member_id()))
  with check (member_id = (select private.my_member_id()));
create policy "delete own items" on public.wishlists for delete to authenticated
  using (member_id = (select private.my_member_id()));

-- ───────────────────────────── Function access ─────────────────────────────

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open() to authenticated;

revoke execute on function
  public.peek_invite(text), public.get_me(), public.set_my_character(smallint), public.mark_ready(),
  public.get_my_recipient(), public.admin_overview(), public.admin_add_member(text),
  public.admin_rename_member(uuid, text), public.admin_remove_member(uuid),
  public.admin_create_invite(uuid), public.admin_reset_account(uuid),
  public.admin_unlock_member(uuid), public.admin_set_auto_draw(boolean),
  public.admin_run_draw(), public.admin_reset_event(text)
from public, anon, authenticated;

grant execute on function
  public.get_me(), public.set_my_character(smallint), public.mark_ready(),
  public.get_my_recipient(), public.admin_overview(), public.admin_add_member(text),
  public.admin_rename_member(uuid, text), public.admin_remove_member(uuid),
  public.admin_create_invite(uuid), public.admin_reset_account(uuid),
  public.admin_unlock_member(uuid), public.admin_set_auto_draw(boolean),
  public.admin_run_draw(), public.admin_reset_event(text)
to authenticated;
grant execute on function public.peek_invite(text) to anon, authenticated;

-- ───────────────────────────── Image storage ─────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wishlist-images', 'wishlist-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Files live at <member_id>/<random>.jpg
create policy "wishlist images: read own or recipient" on storage.objects for select to authenticated
  using (bucket_id = 'wishlist-images' and (storage.foldername(name))[1] in (
    (select private.my_member_id())::text, (select private.my_recipient_id())::text));
create policy "wishlist images: upload own while open" on storage.objects for insert to authenticated
  with check (bucket_id = 'wishlist-images'
    and (storage.foldername(name))[1] = (select private.my_member_id())::text
    and (select private.my_wishlist_open()));
create policy "wishlist images: delete own while open" on storage.objects for delete to authenticated
  using (bucket_id = 'wishlist-images'
    and (storage.foldername(name))[1] = (select private.my_member_id())::text
    and (select private.my_wishlist_open()));

-- ───────────────────────────── RB360 team ─────────────────────────────

with e as (insert into public.events (name) values ('RB360') returning id)
insert into public.members (event_id, display_name, character, created_at)
select e.id, t.name, t.n - 1, now() + t.n * interval '1 millisecond'
from e, (values (1, 'Abinaya'), (2, 'Tharun'), (3, 'Lavanya'), (4, 'Raj Sri'), (5, 'Sarath'),
  (6, 'Kiruthika'), (7, 'Saira'), (8, 'Deva'), (9, 'Mythili'), (10, 'Divya'),
  (11, 'Purna'), (12, 'Likitha')) as t (n, name);

commit;
