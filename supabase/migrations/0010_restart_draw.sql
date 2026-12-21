-- RB360 Secret Santa, part 10: restart the draw so the Santas can be reassigned.
-- Run once in the Supabase SQL editor, after 0009.
--
-- "Restart the draw" (admin, after the event has started):
--   * throws away the current Santa assignments, missions, scores and shared gifts;
--   * keeps everyone's login, wishlist and ready state, and restores the big reveal date;
--   * puts the event back to "not started", so the admin can preview, shuffle and start again;
--   * remembers who had whom, and the next draws avoid giving anyone a Santa or a person they
--     already had (best effort: if that becomes impossible after many restarts it is ignored).
-- A full "Reset the event" forgets that memory.

begin;

create table public.draw_excluded (
  event_id     uuid not null references public.events (id) on delete cascade,
  giver_id     uuid not null,
  recipient_id uuid not null,
  primary key (event_id, giver_id, recipient_id),
  foreign key (event_id, giver_id)     references public.members (event_id, id) on delete cascade,
  foreign key (event_id, recipient_id) references public.members (event_id, id) on delete cascade
);
alter table public.draw_excluded enable row level security;
revoke all on public.draw_excluded from anon, authenticated;

-- A random draw (nobody is their own Santa) that avoids earlier pairs when it can.
create function private.shuffle_pairs(p_event uuid) returns table (giver_id uuid, recipient_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_givers uuid[];
  v_rec uuid[];
  v_try int := 0;
begin
  select array_agg(id order by id) into v_givers from public.members where event_id = p_event;
  if coalesce(cardinality(v_givers), 0) < 3 then raise exception 'NOT_ENOUGH_MEMBERS'; end if;
  loop
    v_try := v_try + 1;
    select array_agg(g order by gen_random_uuid()) into v_rec from unnest(v_givers) g;
    continue when exists (select 1 from generate_subscripts(v_givers, 1) i where v_givers[i] = v_rec[i]);
    exit when v_try > 400 or not exists (
      select 1 from generate_subscripts(v_givers, 1) i
      join public.draw_excluded e on e.event_id = p_event and e.giver_id = v_givers[i] and e.recipient_id = v_rec[i]
    );
  end loop;
  return query select v_givers[i], v_rec[i] from generate_subscripts(v_givers, 1) i;
end $$;

create or replace function private.run_draw(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_done boolean;
  v_count int;
begin
  select draw_complete into v_done from public.events where id = p_event for update;
  if v_done is null then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_done then raise exception 'DRAW_ALREADY_DONE'; end if;

  perform 1 from public.members where event_id = p_event order by id for update;
  select count(*) into v_count from public.members where event_id = p_event;
  if v_count < 3 then raise exception 'NOT_ENOUGH_MEMBERS'; end if;

  if exists (
    select 1 from public.members m
    where m.event_id = p_event
      and (not m.ready or (select count(*) from public.wishlists w where w.member_id = m.id) <> 3)
  ) then
    raise exception 'NOT_EVERYONE_READY';
  end if;

  if exists (select 1 from public.draw_draft where event_id = p_event) then
    if (select count(*) from public.draw_draft where event_id = p_event) <> v_count
       or exists (select 1 from public.draw_draft d where d.event_id = p_event
                  and not exists (select 1 from public.members m where m.id = d.giver_id)) then
      raise exception 'DRAFT_STALE';
    end if;
    insert into public.assignments (giver_id, recipient_id, event_id)
    select giver_id, recipient_id, event_id from public.draw_draft where event_id = p_event;
    delete from public.draw_draft where event_id = p_event;
  else
    insert into public.assignments (giver_id, recipient_id, event_id)
    select s.giver_id, s.recipient_id, p_event from private.shuffle_pairs(p_event) s;
  end if;

  update public.events set draw_complete = true, drawn_at = now() where id = p_event;
end $$;

create or replace function public.admin_shuffle_draw() returns table (
  giver_name text, giver_character smallint, recipient_name text, recipient_character smallint
)
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  perform private.require_open_event(v_event);
  perform 1 from public.events where id = v_event for update;
  delete from public.draw_draft where event_id = v_event;
  insert into public.draw_draft (event_id, giver_id, recipient_id)
  select v_event, s.giver_id, s.recipient_id from private.shuffle_pairs(v_event) s;
  return query
  select g.display_name, g.character, r.display_name, r.character
  from public.draw_draft d
  join public.members g on g.id = d.giver_id
  join public.members r on r.id = d.recipient_id
  where d.event_id = v_event
  order by g.display_name;
end $$;

-- Puts a started event back to "not started" so the Santas can be drawn again.
create function public.admin_restart_draw() returns void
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
      reveal_at = timestamptz '2026-12-24 00:00:00+05:30'
  where id = v_event;
end $$;

-- A full reset also forgets who had whom.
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
      reveal_at = timestamptz '2026-12-24 00:00:00+05:30'
  where id = v_event;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open(),
  private.reveal_open(), private.my_giver_id(), private.team_folder(text),
  private.am_admin() to authenticated;

revoke execute on function public.admin_shuffle_draw(), public.admin_restart_draw(),
  public.admin_reset_event(text) from public, anon, authenticated;
grant execute on function public.admin_shuffle_draw(), public.admin_restart_draw(),
  public.admin_reset_event(text) to authenticated;

commit;
