-- RB360 Secret Santa, part 13: only the admin sees how many tasks each Santa has given.
-- Run once in the Supabase SQL editor, after 0012.
--
-- The leaderboard still shows every Santa's score, completed and changed counts, but the number of
-- tasks GIVEN is now sent to the admin only (everyone else gets null), so it cannot be read from
-- the app either.

begin;

create or replace function public.get_leaderboard() returns table (
  place int, member_name text, member_character smallint,
  given int, completed int, changes int, score int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_event uuid := private.my_event_id();
  v_live boolean := (select private.reveal_open());
  v_admin boolean := (select private.am_admin());
begin
  if not coalesce((select e.draw_complete from public.events e where e.id = v_event), false) then
    raise exception 'EVENT_NOT_STARTED';
  end if;
  return query
  select l.place, m.display_name, m.character,
    case when v_admin then s.given end,
    s.completed, s.changes, greatest(s.completed - s.changes, 0)
  from private.leaderboard(v_event, v_live) l
  join private.member_stats(v_event, v_live) s on s.member_id = l.member_id
  join public.members m on m.id = l.member_id
  order by l.place;
end $$;

commit;
