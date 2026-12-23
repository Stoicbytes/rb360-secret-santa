-- RB360 Secret Santa, part 14: longer task descriptions (up to 500 characters; was 140).
-- Run once in the Supabase SQL editor, after 0013.

begin;

alter table public.missions drop constraint if exists missions_body_check;
alter table public.missions add constraint missions_body_check check (char_length(btrim(body)) between 1 and 500);

create or replace function public.give_mission(p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_to uuid := private.my_recipient_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if v_me is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
  if v_to is null then raise exception 'NO_ASSIGNMENT'; end if;
  if char_length(v_body) not between 1 and 500 then raise exception 'MISSION_TEXT'; end if;
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;
  perform 1 from public.assignments where giver_id = v_me and recipient_id = v_to for update;
  if not found then raise exception 'NO_ASSIGNMENT'; end if;
  if (select count(*) from public.missions
      where giver_id = v_me and recipient_id = v_to and status <> 'cancelled') >= 100 then
    raise exception 'MISSION_LIMIT';
  end if;
  insert into public.missions (event_id, giver_id, recipient_id, body, status)
  values (private.my_event_id(), v_me, v_to, v_body, 'assigned') returning id into v_id;
  return v_id;
end $$;

create or replace function public.change_mission(p_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_old public.missions;
  v_id uuid;
begin
  if char_length(v_body) not between 1 and 500 then raise exception 'MISSION_TEXT'; end if;
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;
  perform private.move_mission(p_id, 'santa', array['change_requested'], 'changed');
  select * into v_old from public.missions where id = p_id;
  insert into public.missions (event_id, giver_id, recipient_id, body, status)
  values (v_old.event_id, v_old.giver_id, v_old.recipient_id, v_body, 'assigned') returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.give_mission(text), public.change_mission(uuid, text)
  from public, anon, authenticated;
grant execute on function public.give_mission(text), public.change_mission(uuid, text) to authenticated;

commit;
