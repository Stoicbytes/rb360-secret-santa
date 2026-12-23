-- RB360 Secret Santa, part 15: the admin can hide the leaderboard from everyone.
-- Run once in the Supabase SQL editor, after 0014.
--
-- The leaderboard is HIDDEN by default from now on. While hidden, nobody gets any rows from
-- get_leaderboard (not even the admin; the admin still has the Scores card on the Admin screen).
-- The admin can switch it on or off at any time from the Admin screen.

begin;

alter table public.events add column leaderboard_visible boolean not null default false;

create function public.admin_set_leaderboard_visible(p_visible boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  update public.events set leaderboard_visible = coalesce(p_visible, false) where id = v_event;
end $$;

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
  if not coalesce((select e.leaderboard_visible from public.events e where e.id = v_event), false) then
    return;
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

revoke execute on function public.admin_set_leaderboard_visible(boolean) from public, anon, authenticated;
grant execute on function public.admin_set_leaderboard_visible(boolean) to authenticated;

commit;
