-- RB360 Secret Santa, part 16: the leaderboard is live and visible.
-- Run once in the Supabase SQL editor, after 0015.
--
--   * Players now see the leaderboard as it is right now, not the midnight snapshot. It moves the
--     moment a Santa marks a task completed. (This makes it easier to work out who someone's Santa
--     is by watching the board; that was the admin's choice.)
--   * Turns the leaderboard on. The admin can still hide it again from the Admin screen.

begin;

create or replace function public.get_leaderboard() returns table (
  place int, member_name text, member_character smallint,
  given int, completed int, changes int, score int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_event uuid := private.my_event_id();
  v_admin boolean := (select private.am_admin());
begin
  if not coalesce((select e.draw_complete from public.events e where e.id = v_event), false) then
    raise exception 'EVENT_NOT_STARTED';
  end if;
  if not coalesce((select e.leaderboard_visible from public.events e where e.id = v_event), false) then
    return;
  end if;
  return query
  select l.place, m.display_name, m.character,
    case when v_admin then s.given end,
    s.completed, s.changes, greatest(s.completed - s.changes, 0)
  from private.leaderboard(v_event, true) l
  join private.member_stats(v_event, true) s on s.member_id = l.member_id
  join public.members m on m.id = l.member_id
  order by l.place;
end $$;

update public.events set leaderboard_visible = true;

commit;
