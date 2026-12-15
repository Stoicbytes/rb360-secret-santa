-- RB360 Secret Santa, part 2: secret missions, the Christmas Eve reveal, gift sharing.
-- Run once in the Supabase SQL editor, after 0001.
--
-- Privacy model
--   * `missions` has RLS on, no policies and no grants. It is reached only through the
--     functions below, and none of them ever returns the other person's identity: a
--     recipient sees "my Santa's" missions without a Santa id, a Santa sees his missions
--     without ever being told anything new (he already knows his recipient).
--   * The full "who was whose Santa" list exists only in get_reveal(), which refuses to
--     answer until events.reveal_at has passed. The clock is the database's, not the phone's.
--   * Opening the reveal early is permanent and public (everyone can see it at once), so the
--     admin cannot unlock, peek and lock again.

begin;

alter table public.events
  add column reveal_at timestamptz not null default timestamptz '2026-12-24 00:00:00+05:30';

-- ───────────────────────────── Helpers ─────────────────────────────

-- True once the draw is done and the reveal time has passed, for the caller's event.
create function private.reveal_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select e.draw_complete and now() >= e.reveal_at
    from public.events e
    where e.id = (select private.my_event_id())
  ), false)
$$;

-- The member who is my Secret Santa (never returned to the client).
create function private.my_giver_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select a.giver_id from public.assignments a
  join public.profiles p on p.member_id = a.recipient_id
  where p.id = (select auth.uid())
$$;

-- Is this storage folder the id of someone on my team?
create function private.team_folder(p_folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.id::text = p_folder and m.event_id = (select private.my_event_id()))
$$;

-- ───────────────────────────── Missions ─────────────────────────────

create table public.missions (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  giver_id     uuid not null,
  recipient_id uuid not null,
  -- Empty only while a Santa has asked for a task and the recipient has not written one yet.
  body         text check (char_length(btrim(body)) between 1 and 140),
  status       text not null check (status in ('requested', 'assigned', 'accepted', 'rejected', 'done', 'completed', 'cancelled')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (giver_id <> recipient_id),
  -- A request has no text yet; a cancelled one may or may not; everything else has text.
  check (case status when 'requested' then body is null when 'cancelled' then true else body is not null end),
  foreign key (event_id, giver_id)     references public.members (event_id, id) on delete cascade,
  foreign key (event_id, recipient_id) references public.members (event_id, id) on delete cascade
);
create index missions_giver on public.missions (giver_id);
create index missions_recipient on public.missions (recipient_id);

alter table public.missions enable row level security;
revoke all on public.missions from anon, authenticated;

-- One open mission per pair at a time, and at most 6 new ones a day.
create function private.check_mission_room(p_giver uuid, p_recipient uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;
  -- Serialises two people creating missions for the same pair at once.
  perform 1 from public.assignments where giver_id = p_giver and recipient_id = p_recipient for update;
  if not found then raise exception 'NO_ASSIGNMENT'; end if;
  if exists (select 1 from public.missions
             where giver_id = p_giver and recipient_id = p_recipient
               and status in ('requested', 'assigned', 'accepted', 'done')) then
    raise exception 'MISSION_ALREADY_OPEN';
  end if;
  if (select count(*) from public.missions
      where giver_id = p_giver and recipient_id = p_recipient
        and created_at > now() - interval '1 day') >= 6 then
    raise exception 'MISSION_LIMIT';
  end if;
end $$;

-- Moves a mission between states. p_as says which side of it the caller must be on.
create function private.move_mission(p_id uuid, p_as text, p_from text[], p_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_m public.missions;
begin
  select * into v_m from public.missions where id = p_id for update;
  if not found
     or (p_as = 'santa' and v_m.giver_id is distinct from v_me)
     or (p_as = 'receiver' and v_m.recipient_id is distinct from v_me) then
    raise exception 'MISSION_NOT_FOUND';
  end if;
  if not (v_m.status = any (p_from)) then raise exception 'MISSION_BAD_STATE'; end if;
  update public.missions set status = p_to, updated_at = now() where id = p_id;
end $$;

-- My missions, from both sides. No ids of the other person, ever.
create function public.get_my_missions() returns table (
  id uuid, role text, body text, status text, created_at timestamptz, updated_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select m.id,
    case when m.giver_id = private.my_member_id() then 'santa' else 'receiver' end,
    m.body, m.status, m.created_at, m.updated_at
  from public.missions m
  where m.giver_id = private.my_member_id() or m.recipient_id = private.my_member_id()
  order by m.created_at desc
$$;

-- Santa asks his person to set him a task.
create function public.request_mission() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_to uuid := private.my_recipient_id();
  v_id uuid;
begin
  if v_me is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
  if v_to is null then raise exception 'NO_ASSIGNMENT'; end if;
  perform private.check_mission_room(v_me, v_to);
  insert into public.missions (event_id, giver_id, recipient_id, status)
  values (private.my_event_id(), v_me, v_to, 'requested') returning id into v_id;
  return v_id;
end $$;

-- The recipient sets a task for whoever their Santa is. Answers a pending request if there is one.
create function public.assign_mission(p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_giver uuid := private.my_giver_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if v_me is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
  if v_giver is null then raise exception 'NO_ASSIGNMENT'; end if;
  if char_length(v_body) not between 1 and 140 then raise exception 'MISSION_TEXT'; end if;
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;

  perform 1 from public.assignments where giver_id = v_giver and recipient_id = v_me for update;
  update public.missions set body = v_body, status = 'assigned', updated_at = now()
  where giver_id = v_giver and recipient_id = v_me and status = 'requested'
  returning id into v_id;
  if v_id is not null then return v_id; end if;

  perform private.check_mission_room(v_giver, v_me);
  insert into public.missions (event_id, giver_id, recipient_id, body, status)
  values (private.my_event_id(), v_giver, v_me, v_body, 'assigned') returning id into v_id;
  return v_id;
end $$;

-- Santa's freedom: accept a task, or turn it down.
create function public.respond_mission(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'santa', array['assigned'], case when p_accept then 'accepted' else 'rejected' end);
end $$;

-- Santa says he has done it, without saying who he is.
create function public.finish_mission(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'santa', array['accepted'], 'done');
end $$;

-- The recipient confirms it really happened. Only now does it count for points.
create function public.confirm_mission(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'receiver', array['done'], 'completed');
end $$;

-- Takes back a request (Santa) or a task not yet accepted (recipient).
create function public.cancel_mission(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.my_member_id(); v_m public.missions;
begin
  select * into v_m from public.missions where id = p_id for update;
  if not found or v_me not in (v_m.giver_id, v_m.recipient_id) then raise exception 'MISSION_NOT_FOUND'; end if;
  if not ((v_m.giver_id = v_me and v_m.status = 'requested') or (v_m.recipient_id = v_me and v_m.status = 'assigned')) then
    raise exception 'MISSION_BAD_STATE';
  end if;
  update public.missions set status = 'cancelled', updated_at = now() where id = p_id;
end $$;

-- ───────────────────────────── The reveal ─────────────────────────────

create function public.reveal_info() returns table (reveal_at timestamptz, is_open boolean)
language sql stable security definer set search_path = '' as $$
  select e.reveal_at, (e.draw_complete and now() >= e.reveal_at)
  from public.events e where e.id = private.my_event_id()
$$;

-- Everyone's Santa at once, plus how many tasks each Santa completed. Locked until the time.
create function public.get_reveal() returns table (
  giver_name text, giver_character smallint, recipient_name text, recipient_character smallint, completed int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.reveal_open()) then raise exception 'REVEAL_LOCKED'; end if;
  return query
  select g.display_name, g.character, r.display_name, r.character,
    (select count(*)::int from public.missions x where x.giver_id = a.giver_id and x.status = 'completed')
  from public.assignments a
  join public.members g on g.id = a.giver_id
  join public.members r on r.id = a.recipient_id
  where a.event_id = (select private.my_event_id())
  order by g.display_name;
end $$;

-- Sets when the reveal opens (or "now"). Once it is open it cannot be closed again.
create function public.admin_set_reveal_at(p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  if p_at is null then raise exception 'REVEAL_TIME_REQUIRED'; end if;
  if (select private.reveal_open()) then raise exception 'REVEAL_ALREADY_OPEN'; end if;
  update public.events set reveal_at = p_at where id = v_event;
end $$;

-- A reset now also clears missions and gift posts.
create or replace function public.admin_reset_event(p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  if p_confirm is distinct from 'RESET' then raise exception 'CONFIRMATION_REQUIRED'; end if;
  perform 1 from public.events where id = v_event for update;
  delete from public.missions where event_id = v_event;
  delete from public.gift_posts where event_id = v_event;
  delete from public.assignments where event_id = v_event;
  update public.members set ready = false, ready_at = null where event_id = v_event;
  update public.events set draw_complete = false, drawn_at = null, auto_draw = false where id = v_event;
end $$;

-- ───────────────────────────── Gift sharing ─────────────────────────────

create table public.gift_posts (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  note       text check (char_length(btrim(note)) between 1 and 300),
  image_path text check (image_path like member_id::text || '/%' and image_path not like '%..%'),
  created_at timestamptz not null default now(),
  check (note is not null or image_path is not null)
);
create index gift_posts_event on public.gift_posts (event_id, created_at desc);

alter table public.gift_posts enable row level security;
revoke all on public.gift_posts from anon, authenticated;
grant select on public.gift_posts to authenticated;

create policy "team sees gift posts after the reveal" on public.gift_posts for select to authenticated
  using (event_id = (select private.my_event_id()) and (select private.reveal_open()));

create function public.post_gift(p_note text, p_image_path text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_id uuid;
begin
  if v_me is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
  if not (select private.reveal_open()) then raise exception 'REVEAL_LOCKED'; end if;
  if (select count(*) from public.gift_posts where member_id = v_me) >= 5 then raise exception 'POST_LIMIT'; end if;
  insert into public.gift_posts (event_id, member_id, note, image_path)
  values (private.my_event_id(), v_me, nullif(btrim(p_note), ''), nullif(p_image_path, ''))
  returning id into v_id;
  return v_id;
end $$;

create function public.delete_gift_post(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  delete from public.gift_posts where id = p_id and member_id = private.my_member_id() returning image_path into v_path;
  if not found then raise exception 'POST_NOT_FOUND'; end if;
  return v_path;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-photos', 'gift-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "gift photos: team reads after the reveal" on storage.objects for select to authenticated
  using (bucket_id = 'gift-photos' and (select private.reveal_open())
    and (select private.team_folder((storage.foldername(name))[1])));
create policy "gift photos: upload own after the reveal" on storage.objects for insert to authenticated
  with check (bucket_id = 'gift-photos'
    and (storage.foldername(name))[1] = (select private.my_member_id())::text
    and (select private.reveal_open()));
create policy "gift photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'gift-photos' and (storage.foldername(name))[1] = (select private.my_member_id())::text);

-- ───────────────────────────── Function access ─────────────────────────────

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open(),
  private.reveal_open(), private.my_giver_id(), private.team_folder(text) to authenticated;

revoke execute on function
  public.get_my_missions(), public.request_mission(), public.assign_mission(text),
  public.respond_mission(uuid, boolean), public.finish_mission(uuid), public.confirm_mission(uuid),
  public.cancel_mission(uuid), public.reveal_info(), public.get_reveal(),
  public.admin_set_reveal_at(timestamptz), public.post_gift(text, text), public.delete_gift_post(uuid),
  public.admin_reset_event(text)
from public, anon, authenticated;

grant execute on function
  public.get_my_missions(), public.request_mission(), public.assign_mission(text),
  public.respond_mission(uuid, boolean), public.finish_mission(uuid), public.confirm_mission(uuid),
  public.cancel_mission(uuid), public.reveal_info(), public.get_reveal(),
  public.admin_set_reveal_at(timestamptz), public.post_gift(text, text), public.delete_gift_post(uuid),
  public.admin_reset_event(text)
to authenticated;

commit;
