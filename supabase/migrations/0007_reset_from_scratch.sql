-- RB360 Secret Santa, part 7: "Reset the event" starts everyone except the admin from scratch.
-- Run once in the Supabase SQL editor, after 0006.
--
-- A reset now:
--   * wipes the draw, missions, scores and shared gifts, and restores the big reveal date (as before);
--   * for everyone EXCEPT the admin: deletes their login, wishlist, photo and any open invite, and
--     un-readies them. Their names stay on the team list, so the admin only has to send each person
--     a fresh invite link ("Invite 🔗");
--   * leaves the admin's own login, name, photo and wishlist alone (the admin just has to ready up again).

begin;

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

  delete from public.missions where event_id = v_event;
  delete from public.gift_posts where event_id = v_event;
  delete from public.assignments where event_id = v_event;

  -- Un-ready first: the wishlist guard refuses to delete items of a ready member.
  update public.members set ready = false, ready_at = null where event_id = v_event;

  delete from public.wishlists where member_id = any (v_others);
  delete from public.member_invites where member_id = any (v_others);
  update public.members set photo_path = null where id = any (v_others);
  -- Deleting the login also deletes its profile (the link to the member).
  delete from auth.users where id in (select p.id from public.profiles p where p.member_id = any (v_others));

  update public.events
  set draw_complete = false, drawn_at = null, auto_draw = false,
      reveal_at = timestamptz '2026-12-24 00:00:00+05:30'
  where id = v_event;
end $$;

revoke execute on function public.admin_reset_event(text) from public, anon, authenticated;
grant execute on function public.admin_reset_event(text) to authenticated;

commit;
