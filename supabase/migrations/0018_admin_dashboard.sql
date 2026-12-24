-- RB360 Secret Santa, part 18: admin dashboard data, co-admins, and "peek" views.
-- Run once in the Supabase SQL editor, after 0017.
--
--   * admin_set_role: an admin can make another joined person an admin, or take it away.
--   * admin_dashboard: every person's task numbers in one call.
--   * admin_peek_pairs / admin_peek_tasks: who is Santa to whom, and every task's text. These are
--     HIDDEN in the app and only run when an admin taps to look, so the surprise is kept for anyone
--     who does not want to see. Any admin can see them (including a co-admin).
--   * get_team_progress: one team-wide completed/assigned total for the Missions tab (aggregates
--     only, shown when the leaderboard is visible).

begin;

create function public.admin_set_role(p_member uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform private.require_member(v_event, p_member);
  if p_member = private.my_member_id() then raise exception 'CANNOT_CHANGE_SELF'; end if;
  update public.profiles set role = case when coalesce(p_admin, false) then 'admin' else 'participant' end
  where member_id = p_member;
  if not found then raise exception 'NOT_JOINED'; end if;
end $$;

-- Per person: as the one doing tasks (assigned, completed, changes asked, change requests waiting)
-- and as a Santa (tasks given, and how many of those their person completed).
create function public.admin_dashboard() returns table (
  member_id uuid, assigned int, completed int, changes int, waiting_changes int,
  santa_given int, santa_completed int
)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  return query
  select m.id,
    (select count(*)::int from public.missions x where x.recipient_id = m.id and x.status in ('assigned', 'change_requested', 'completed', 'changed')),
    (select count(*)::int from public.missions x where x.recipient_id = m.id and x.status = 'completed'),
    (select count(*)::int from public.missions x where x.recipient_id = m.id and x.status = 'changed'),
    (select count(*)::int from public.missions x where x.recipient_id = m.id and x.status = 'change_requested'),
    (select count(*)::int from public.missions x where x.giver_id = m.id and x.status in ('assigned', 'change_requested', 'completed', 'changed')),
    (select count(*)::int from public.missions x where x.giver_id = m.id and x.status = 'completed')
  from public.members m
  where m.event_id = v_event;
end $$;

create function public.admin_peek_pairs() returns table (
  giver_name text, giver_character smallint, recipient_name text, recipient_character smallint
)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  if not (select draw_complete from public.events where id = v_event) then raise exception 'DRAW_NOT_DONE'; end if;
  return query
  select g.display_name, g.character, r.display_name, r.character
  from public.assignments a
  join public.members g on g.id = a.giver_id
  join public.members r on r.id = a.recipient_id
  where a.event_id = v_event
  order by g.display_name;
end $$;

create function public.admin_peek_tasks() returns table (
  giver_name text, recipient_name text, body text, status text, created_at timestamptz, updated_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  return query
  select g.display_name, r.display_name, x.body, x.status, x.created_at, x.updated_at
  from public.missions x
  join public.members g on g.id = x.giver_id
  join public.members r on r.id = x.recipient_id
  where x.event_id = v_event
  order by x.created_at desc;
end $$;

create function public.get_team_progress() returns table (completed int, assigned int)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.my_event_id();
begin
  if not coalesce((select e.draw_complete and e.leaderboard_visible from public.events e where e.id = v_event), false) then
    return;
  end if;
  return query
  select (count(*) filter (where x.status = 'completed'))::int,
         (count(*) filter (where x.status in ('assigned', 'change_requested', 'completed', 'changed')))::int
  from public.missions x where x.event_id = v_event;
end $$;

revoke execute on function
  public.admin_set_role(uuid, boolean), public.admin_dashboard(), public.admin_peek_pairs(),
  public.admin_peek_tasks(), public.get_team_progress()
from public, anon, authenticated;
grant execute on function
  public.admin_set_role(uuid, boolean), public.admin_dashboard(), public.admin_peek_pairs(),
  public.admin_peek_tasks(), public.get_team_progress()
to authenticated;

commit;
