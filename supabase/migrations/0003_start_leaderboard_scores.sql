-- RB360 Secret Santa, part 3: admin starts the event, names-only leaderboard, admin scores.
-- Run once in the Supabase SQL editor, after 0001 and 0002.
--
--   * The draw no longer runs by itself. When everyone is ready, Deva starts the event.
--   * Everybody sees a live leaderboard of NAMES in rank order. The numbers are never sent to
--     players: not on the leaderboard and not in the big reveal (which now returns a place).
--   * Only the admin can ask for the real scores.
--   * Resetting the event also puts the reveal date back, so a trial run leaves no trace.

begin;

alter table public.events alter column auto_draw set default false;
update public.events set auto_draw = false;

-- Rank of every member in an event by confirmed tasks. Ties are broken by name, so a tie says
-- nothing. Internal only: it is not callable from the API.
create function private.leaderboard(p_event uuid) returns table (member_id uuid, place int)
language sql stable security definer set search_path = '' as $$
  select m.id,
    (row_number() over (order by
      (select count(*) from public.missions x where x.giver_id = m.id and x.status = 'completed') desc,
      lower(m.display_name), m.id))::int
  from public.members m
  where m.event_id = p_event
$$;

-- Names in rank order, no scores. Available once the event has started.
create function public.get_leaderboard() returns table (place int, member_name text, member_character smallint)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.my_event_id();
begin
  if not coalesce((select e.draw_complete from public.events e where e.id = v_event), false) then
    raise exception 'EVENT_NOT_STARTED';
  end if;
  return query
  select l.place, m.display_name, m.character
  from private.leaderboard(v_event) l join public.members m on m.id = l.member_id
  order by l.place;
end $$;

-- The big reveal, now with a place instead of a score.
drop function public.get_reveal();
create function public.get_reveal() returns table (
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
  join private.leaderboard(v_event) l on l.member_id = a.giver_id
  where a.event_id = v_event
  order by g.display_name;
end $$;

-- The only place real scores come out.
create function public.admin_scores() returns table (member_id uuid, completed int, passed int)
language plpgsql stable security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  return query
  select m.id,
    (select count(*)::int from public.missions x where x.giver_id = m.id and x.status = 'completed'),
    (select count(*)::int from public.missions x where x.giver_id = m.id and x.status = 'rejected')
  from public.members m where m.event_id = v_event;
end $$;

-- A reset also restores the reveal date (an early "open now" during a trial is undone).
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
  update public.events
  set draw_complete = false, drawn_at = null, auto_draw = false,
      reveal_at = timestamptz '2026-12-24 00:00:00+05:30'
  where id = v_event;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open(),
  private.reveal_open(), private.my_giver_id(), private.team_folder(text) to authenticated;

revoke execute on function
  public.get_leaderboard(), public.get_reveal(), public.admin_scores(), public.admin_reset_event(text)
from public, anon, authenticated;
grant execute on function
  public.get_leaderboard(), public.get_reveal(), public.admin_scores(), public.admin_reset_event(text)
to authenticated;

commit;
