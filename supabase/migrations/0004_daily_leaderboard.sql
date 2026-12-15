-- RB360 Secret Santa, part 4: the players' leaderboard updates once a day.
-- Run once in the Supabase SQL editor, after 0001 to 0003.
--
-- A live leaderboard lets a sharp player work out their Santa: confirm a task, watch who moves
-- up. So players now see a snapshot that only counts tasks confirmed BEFORE today began
-- (midnight, India time). Several confirmations land in the same jump, which hides who did what.
-- The big reveal ranks live, because by then the secret is over, and so does the leaderboard
-- once the reveal is open. The admin's own score view is unchanged and live.

begin;

-- Replaces the one-argument version from 0003. p_live = true counts every confirmed task;
-- false counts only those confirmed before the start of today in India.
drop function private.leaderboard(uuid);
create function private.leaderboard(p_event uuid, p_live boolean) returns table (member_id uuid, place int)
language sql stable security definer set search_path = '' as $$
  select m.id,
    (row_number() over (order by
      (select count(*) from public.missions x
       where x.giver_id = m.id and x.status = 'completed'
         and (p_live or x.updated_at < (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'))) desc,
      lower(m.display_name), m.id))::int
  from public.members m
  where m.event_id = p_event
$$;

create or replace function public.get_leaderboard() returns table (place int, member_name text, member_character smallint)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.my_event_id();
begin
  if not coalesce((select e.draw_complete from public.events e where e.id = v_event), false) then
    raise exception 'EVENT_NOT_STARTED';
  end if;
  return query
  select l.place, m.display_name, m.character
  from private.leaderboard(v_event, (select private.reveal_open())) l
  join public.members m on m.id = l.member_id
  order by l.place;
end $$;

create or replace function public.get_reveal() returns table (
  giver_name text, giver_character smallint, recipient_name text, recipient_character smallint, place int
)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.my_event_id();
begin
  if not (select private.reveal_open()) then raise exception 'REVEAL_LOCKED'; end if;
  return query
  select g.display_name, g.character, r.display_name, r.character, l.place
  from public.assignments a
  join public.members g on g.id = a.giver_id
  join public.members r on r.id = a.recipient_id
  join private.leaderboard(v_event, true) l on l.member_id = a.giver_id
  where a.event_id = v_event
  order by g.display_name;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open(),
  private.reveal_open(), private.my_giver_id(), private.team_folder(text) to authenticated;

commit;
