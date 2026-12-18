-- RB360 Secret Santa, part 9: the admin can preview the Santas, shuffle, then start.
-- Run once in the Supabase SQL editor, after 0008.
--
-- Before the event starts, the admin can ask for a shuffle, see who would be Santa to whom,
-- shuffle again as often as wanted, and then start the event. Starting uses exactly the pairs
-- last shown. The admin can also still start without looking: that picks a fresh random draw
-- nobody sees. Closing the preview throws the shown pairs away.
--
-- A preview is kept in `draw_draft`, which has RLS on and no grants: only the admin functions
-- below can reach it, and nobody else ever learns anything from it.

begin;

create table public.draw_draft (
  event_id     uuid not null references public.events (id) on delete cascade,
  giver_id     uuid not null,
  recipient_id uuid not null,
  primary key (event_id, giver_id),
  foreign key (event_id, giver_id)     references public.members (event_id, id) on delete cascade,
  foreign key (event_id, recipient_id) references public.members (event_id, id) on delete cascade,
  check (giver_id <> recipient_id)
);
alter table public.draw_draft enable row level security;
revoke all on public.draw_draft from anon, authenticated;

-- The draw now uses the admin's previewed pairs when there are any, else a random shuffle.
create or replace function private.run_draw(p_event uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_done boolean;
  v_givers uuid[];
  v_recipients uuid[];
  v_count int;
begin
  select draw_complete into v_done from public.events where id = p_event for update;
  if v_done is null then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_done then raise exception 'DRAW_ALREADY_DONE'; end if;

  perform 1 from public.members where event_id = p_event order by id for update;

  select array_agg(id order by id) into v_givers from public.members where event_id = p_event;
  v_count := coalesce(cardinality(v_givers), 0);
  if v_count < 3 then raise exception 'NOT_ENOUGH_MEMBERS'; end if;

  if exists (
    select 1 from public.members m
    where m.event_id = p_event
      and (not m.ready or (select count(*) from public.wishlists w where w.member_id = m.id) <> 3)
  ) then
    raise exception 'NOT_EVERYONE_READY';
  end if;

  if exists (select 1 from public.draw_draft where event_id = p_event) then
    -- The previewed pairs must still cover exactly the current team.
    if (select count(*) from public.draw_draft where event_id = p_event) <> v_count
       or exists (select 1 from public.draw_draft d where d.event_id = p_event
                  and not exists (select 1 from public.members m where m.id = d.giver_id)) then
      raise exception 'DRAFT_STALE';
    end if;
    insert into public.assignments (giver_id, recipient_id, event_id)
    select giver_id, recipient_id, event_id from public.draw_draft where event_id = p_event;
    delete from public.draw_draft where event_id = p_event;
  else
    loop
      select array_agg(g order by gen_random_uuid()) into v_recipients from unnest(v_givers) g;
      exit when not exists (
        select 1 from generate_subscripts(v_givers, 1) i where v_givers[i] = v_recipients[i]
      );
    end loop;
    insert into public.assignments (giver_id, recipient_id, event_id)
    select v_givers[i], v_recipients[i], p_event from generate_subscripts(v_givers, 1) i;
  end if;

  update public.events set draw_complete = true, drawn_at = now() where id = p_event;
end $$;

-- Shuffles and shows the pairs. Call it again to shuffle again.
create function public.admin_shuffle_draw() returns table (
  giver_name text, giver_character smallint, recipient_name text, recipient_character smallint
)
language plpgsql security definer set search_path = '' as $$
declare
  v_event uuid := private.require_admin();
  v_givers uuid[];
  v_recipients uuid[];
begin
  perform private.require_open_event(v_event);
  perform 1 from public.events where id = v_event for update;
  select array_agg(id order by id) into v_givers from public.members where event_id = v_event;
  if coalesce(cardinality(v_givers), 0) < 3 then raise exception 'NOT_ENOUGH_MEMBERS'; end if;
  loop
    select array_agg(g order by gen_random_uuid()) into v_recipients from unnest(v_givers) g;
    exit when not exists (
      select 1 from generate_subscripts(v_givers, 1) i where v_givers[i] = v_recipients[i]
    );
  end loop;
  delete from public.draw_draft where event_id = v_event;
  insert into public.draw_draft (event_id, giver_id, recipient_id)
  select v_event, v_givers[i], v_recipients[i] from generate_subscripts(v_givers, 1) i;
  return query
  select g.display_name, g.character, r.display_name, r.character
  from public.draw_draft d
  join public.members g on g.id = d.giver_id
  join public.members r on r.id = d.recipient_id
  where d.event_id = v_event
  order by g.display_name;
end $$;

-- Throws the previewed pairs away (the admin closed the preview without starting).
create function public.admin_discard_draft() returns void
language plpgsql security definer set search_path = '' as $$
declare v_event uuid := private.require_admin();
begin
  delete from public.draw_draft where event_id = v_event;
end $$;

-- Adding or removing people invalidates any preview.
create function private.drop_draft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.draw_draft where event_id = coalesce(new.event_id, old.event_id);
  return null;
end $$;
create trigger drop_draft_on_team_change
after insert or delete on public.members
for each row execute function private.drop_draft();

-- A reset also clears any preview.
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

revoke execute on function public.admin_shuffle_draw(), public.admin_discard_draft(),
  public.admin_reset_event(text) from public, anon, authenticated;
grant execute on function public.admin_shuffle_draw(), public.admin_discard_draft(),
  public.admin_reset_event(text) to authenticated;

commit;
