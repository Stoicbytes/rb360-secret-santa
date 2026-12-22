-- RB360 Secret Santa, part 12: the big reveal and the end of the game move to 31 December.
-- Run once in the Supabase SQL editor, after 0011.
--
--   * The reveal now opens at 00:00 on 31 December 2026 (India time), and missions close then.
--     (Before, it was 24 December.) Change it in ONE place later: private.default_reveal_at().
--   * Applies to the current event right away, unless the reveal is already open (an open reveal
--     can never be closed again).
--   * "Restart the draw" and "Reset the event" restore this date too.

begin;

create function private.default_reveal_at() returns timestamptz
language sql immutable as $$ select timestamptz '2026-12-31 00:00:00+05:30' $$;

alter table public.events alter column reveal_at set default timestamptz '2026-12-31 00:00:00+05:30';

update public.events set reveal_at = private.default_reveal_at()
where not (draw_complete and now() >= reveal_at);

create or replace function public.admin_restart_draw() returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform 1 from public.events where id = v_event for update;
  if not (select draw_complete from public.events where id = v_event) then raise exception 'DRAW_NOT_DONE'; end if;
  insert into public.draw_excluded (event_id, giver_id, recipient_id)
  select event_id, giver_id, recipient_id from public.assignments where event_id = v_event
  on conflict do nothing;
  delete from public.missions where event_id = v_event;
  delete from public.gift_posts where event_id = v_event;
  delete from public.draw_draft where event_id = v_event;
  delete from public.assignments where event_id = v_event;
  update public.events
  set draw_complete = false, drawn_at = null,
      reveal_at = private.default_reveal_at()
  where id = v_event;
end $$;

create or replace function public.admin_reset_event(p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_event uuid := private.require_admin();
  v_others uuid[];
begin
  if p_confirm is distinct from 'RESET' then raise exception 'CONFIRMATION_REQUIRED'; end if;
  perform 1 from public.events where id = v_event for update;

  select coalesce(array_agg(m.id), '{}') into v_others
  from public.members m
  where m.event_id = v_event
    and not exists (select 1 from public.profiles p where p.member_id = m.id and p.role = 'admin');

  delete from public.draw_draft where event_id = v_event;
  delete from public.draw_excluded where event_id = v_event;
  delete from public.missions where event_id = v_event;
  delete from public.gift_posts where event_id = v_event;
  delete from public.assignments where event_id = v_event;

  update public.members set ready = false, ready_at = null where event_id = v_event;

  delete from public.wishlists where member_id = any (v_others);
  delete from public.member_invites where member_id = any (v_others);
  update public.members set photo_path = null where id = any (v_others);
  delete from auth.users where id in (select p.id from public.profiles p where p.member_id = any (v_others));

  perform private.ensure_team(v_event);

  update public.events
  set draw_complete = false, drawn_at = null, auto_draw = false,
      reveal_at = private.default_reveal_at()
  where id = v_event;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open(),
  private.reveal_open(), private.my_giver_id(), private.team_folder(text),
  private.am_admin() to authenticated;

revoke execute on function public.admin_restart_draw(), public.admin_reset_event(text)
  from public, anon, authenticated;
grant execute on function public.admin_restart_draw(), public.admin_reset_event(text) to authenticated;

commit;
