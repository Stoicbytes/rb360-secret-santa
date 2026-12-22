-- RB360 Secret Santa, part 11: unlimited tasks, change requests, and a detailed leaderboard.
-- Run once in the Supabase SQL editor, after 0010.
--
--   * Santa can give any number of tasks (a safety ceiling of 100 stops runaway spam). Giving at
--     least 3 is expected of every Santa; the leaderboard shows each Santa's progress towards it.
--   * The person receiving a task can ask for it to be changed. Santa then gives a replacement
--     (that is "changing" the task) and loses 1 point for each task changed.
--     Score = tasks completed - tasks changed, never below 0.
--   * The leaderboard now shows every Santa's progress: given, completed, changes and score.
--     Players still see the once-a-day snapshot (midnight, India time), so the numbers cannot be
--     used to watch someone's task get ticked off in real time. The big reveal and the admin are live.

begin;

alter table public.missions drop constraint if exists missions_status_check;
alter table public.missions add constraint missions_status_check check (status in
  ('requested', 'assigned', 'accepted', 'rejected', 'done', 'completed', 'cancelled', 'change_requested', 'changed'));

-- ───────────────────────────── Stats and ranking ─────────────────────────────

-- Per member: tasks given, completed and changed. p_live = false counts only what happened
-- before today began in India (the players' daily snapshot).
create function private.member_stats(p_event uuid, p_live boolean)
returns table (member_id uuid, given int, completed int, changes int)
language sql stable security definer set search_path = '' as $$
  with c as (select (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as cutoff)
  select m.id,
    (count(*) filter (where x.status in ('assigned', 'change_requested', 'completed', 'changed')
                        and (p_live or x.created_at < c.cutoff)))::int,
    (count(*) filter (where x.status = 'completed' and (p_live or x.updated_at < c.cutoff)))::int,
    (count(*) filter (where x.status = 'changed' and (p_live or x.updated_at < c.cutoff)))::int
  from c, public.members m
  left join public.missions x on x.giver_id = m.id
  where m.event_id = p_event
  group by m.id
$$;

-- Same signature as before, so everything that uses it keeps working. Ranked by score, then by
-- tasks completed; ties fall back to name.
create or replace function private.leaderboard(p_event uuid, p_live boolean) returns table (member_id uuid, place int)
language sql stable security definer set search_path = '' as $$
  select s.member_id,
    (row_number() over (order by
      greatest(s.completed - s.changes, 0) desc, s.completed desc, lower(m.display_name), m.id))::int
  from private.member_stats(p_event, p_live) s
  join public.members m on m.id = s.member_id
$$;

drop function public.get_leaderboard();
create function public.get_leaderboard() returns table (
  place int, member_name text, member_character smallint,
  given int, completed int, changes int, score int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_event uuid := private.my_event_id();
  v_live boolean := (select private.reveal_open());
begin
  if not coalesce((select e.draw_complete from public.events e where e.id = v_event), false) then
    raise exception 'EVENT_NOT_STARTED';
  end if;
  return query
  select l.place, m.display_name, m.character, s.given, s.completed, s.changes, greatest(s.completed - s.changes, 0)
  from private.leaderboard(v_event, v_live) l
  join private.member_stats(v_event, v_live) s on s.member_id = l.member_id
  join public.members m on m.id = l.member_id
  order by l.place;
end $$;

-- Admin view: "passed" now means tasks changed.
create or replace function public.admin_scores() returns table (member_id uuid, completed int, passed int)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  return query
  select s.member_id, s.completed, s.changes from private.member_stats(v_event, true) s;
end $$;

-- ───────────────────────────── Tasks ─────────────────────────────

create or replace function public.give_mission(p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_to uuid := private.my_recipient_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if v_me is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
  if v_to is null then raise exception 'NO_ASSIGNMENT'; end if;
  if char_length(v_body) not between 1 and 140 then raise exception 'MISSION_TEXT'; end if;
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;
  perform 1 from public.assignments where giver_id = v_me and recipient_id = v_to for update;
  if not found then raise exception 'NO_ASSIGNMENT'; end if;
  if (select count(*) from public.missions
      where giver_id = v_me and recipient_id = v_to and status <> 'cancelled') >= 100 then
    raise exception 'MISSION_LIMIT';
  end if;
  insert into public.missions (event_id, giver_id, recipient_id, body, status)
  values (private.my_event_id(), v_me, v_to, v_body, 'assigned') returning id into v_id;
  return v_id;
end $$;

-- The receiver asks for a task to be changed.
create function public.request_mission_change(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'receiver', array['assigned'], 'change_requested');
end $$;

-- Santa replaces a task the receiver asked to change. The old task counts as "changed"
-- (-1 point) and a new one is given in its place.
create function public.change_mission(p_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_old public.missions;
  v_id uuid;
begin
  if char_length(v_body) not between 1 and 140 then raise exception 'MISSION_TEXT'; end if;
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;
  perform private.move_mission(p_id, 'santa', array['change_requested'], 'changed');
  select * into v_old from public.missions where id = p_id;
  insert into public.missions (event_id, giver_id, recipient_id, body, status)
  values (v_old.event_id, v_old.giver_id, v_old.recipient_id, v_body, 'assigned') returning id into v_id;
  return v_id;
end $$;

-- Santa can also complete a task the receiver asked to change (they did it anyway).
create or replace function public.complete_mission(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'santa', array['assigned', 'change_requested'], 'completed');
end $$;

revoke execute on function
  public.get_leaderboard(), public.admin_scores(), public.give_mission(text),
  public.request_mission_change(uuid), public.change_mission(uuid, text), public.complete_mission(uuid)
from public, anon, authenticated;
grant execute on function
  public.get_leaderboard(), public.admin_scores(), public.give_mission(text),
  public.request_mission_change(uuid), public.change_mission(uuid, text), public.complete_mission(uuid)
to authenticated;

commit;
