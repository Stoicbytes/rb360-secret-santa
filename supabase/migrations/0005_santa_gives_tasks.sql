-- RB360 Secret Santa, part 5: Santa gives the tasks.
-- Run once in the Supabase SQL editor, after 0004.
--
-- New mission flow (replaces the old "recipient writes a task for Santa" flow):
--   * Santa writes up to 3 tasks in total for the person he is Santa for.
--   * That person sees them as "from your Secret Santa" and never learns who it is.
--   * Once the person has done a task, Santa marks it completed. Only completed tasks score.
--   * Santa may take back a task he has not yet marked completed; a taken-back task does not
--     use up one of his 3.
-- Statuses used from now on: 'assigned' (given, not done yet) and 'completed' (marked done by
-- Santa) and 'cancelled' (taken back). The older statuses stay allowed so old rows remain valid.

begin;

-- Tasks still in flight under the old flow can no longer be finished, so close them. Tasks that
-- were already confirmed ('completed') keep their points.
update public.missions set status = 'cancelled', updated_at = now()
where status in ('requested', 'assigned', 'accepted', 'done');

drop function public.request_mission();
drop function public.assign_mission(text);
drop function public.respond_mission(uuid, boolean);
drop function public.finish_mission(uuid);
drop function public.confirm_mission(uuid);
drop function private.check_mission_room(uuid, uuid);

-- Santa gives his person a task. At most 3 in total.
create function public.give_mission(p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.my_member_id();
  v_to uuid := private.my_recipient_id();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if v_me is null then raise exception 'NO_PROFILE' using errcode = '42501'; end if;
  if v_to is null then raise exception 'NO_ASSIGNMENT'; end if;
  if char_length(v_body) not between 1 and 140 then raise exception 'MISSION_TEXT'; end if;
  if (select private.reveal_open()) then raise exception 'MISSIONS_CLOSED'; end if;
  -- Serialises two taps for the same pair, so the limit cannot be beaten.
  perform 1 from public.assignments where giver_id = v_me and recipient_id = v_to for update;
  if not found then raise exception 'NO_ASSIGNMENT'; end if;
  if (select count(*) from public.missions
      where giver_id = v_me and recipient_id = v_to and status in ('assigned', 'completed')) >= 3 then
    raise exception 'MISSION_LIMIT';
  end if;
  insert into public.missions (event_id, giver_id, recipient_id, body, status)
  values (private.my_event_id(), v_me, v_to, v_body, 'assigned') returning id into v_id;
  return v_id;
end $$;

-- Santa marks a task completed once his person has done it. Only now does it count for points.
create function public.complete_mission(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'santa', array['assigned'], 'completed');
end $$;

-- Santa takes back a task that is not completed yet.
create or replace function public.cancel_mission(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.move_mission(p_id, 'santa', array['assigned'], 'cancelled');
end $$;

revoke execute on function
  public.give_mission(text), public.complete_mission(uuid), public.cancel_mission(uuid)
from public, anon, authenticated;
grant execute on function
  public.give_mission(text), public.complete_mission(uuid), public.cancel_mission(uuid)
to authenticated;

commit;
