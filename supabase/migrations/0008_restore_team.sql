-- RB360 Secret Santa, part 8: make sure every teammate is on the list.
-- Run once in the Supabase SQL editor, after 0007.
--
--   * Adds any of the 12 original teammates who are missing from the team list right now
--     (matched by name, ignoring capitals and spaces at the ends).
--   * "Reset the event" now does the same, so a reset always gives you the full team again.
--     Everything else it does is unchanged from 0007.
-- If you renamed someone (for example "Tharun" to "Tharun K"), the original name counts as
-- missing and comes back as a new person: rename or remove the extra one afterwards.

begin;

create function private.ensure_team(p_event uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.members (event_id, display_name, character, created_at)
  select p_event, t.name, t.n - 1, now() + t.n * interval '1 millisecond'
  from (values (1, 'Abinaya'), (2, 'Tharun'), (3, 'Lavanya'), (4, 'Raj Sri'), (5, 'Sarath'),
    (6, 'Kiruthika'), (7, 'Saira'), (8, 'Deva'), (9, 'Mythili'), (10, 'Divya'),
    (11, 'Purna'), (12, 'Likitha')) as t (n, name)
  where not exists (select 1 from public.members m
                    where m.event_id = p_event and lower(btrim(m.display_name)) = lower(t.name))
$$;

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
  delete from auth.users where id in (select p.id from public.profiles p where p.member_id = any (v_others));

  perform private.ensure_team(v_event);

  update public.events
  set draw_complete = false, drawn_at = null, auto_draw = false,
      reveal_at = timestamptz '2026-12-24 00:00:00+05:30'
  where id = v_event;
end $$;

revoke execute on function public.admin_reset_event(text) from public, anon, authenticated;
grant execute on function public.admin_reset_event(text) to authenticated;

-- Fill in anyone missing right now.
select private.ensure_team(id) from public.events;

commit;
