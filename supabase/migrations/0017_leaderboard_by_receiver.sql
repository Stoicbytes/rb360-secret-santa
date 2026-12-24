-- RB360 Secret Santa, part 17: the leaderboard ranks the people who DO the tasks.
-- Run once in the Supabase SQL editor, after 0016.
--
-- Before, the board counted tasks per Santa (tasks they gave that were completed). It now counts
-- per person receiving the tasks:
--   * completed = tasks given to that person that their Santa has marked completed;
--   * changes   = tasks that person asked to change and that the Santa then replaced (-1 point each);
--   * score     = completed - changes, never below 0;
--   * assigned  = how many tasks that person was given (sent to the admin only).
-- The admin's scores view follows the same rules. The big reveal's "Sneakiest Santa" ranking is
-- unchanged: it still ranks the Santas, by the tasks they gave that were completed minus changes.

begin;

-- Per member, as the person receiving tasks. (Same signature as before.)
create or replace function private.member_stats(p_event uuid, p_live boolean)
returns table (member_id uuid, given int, completed int, changes int)
language sql stable security definer set search_path = '' as $$
  with c as (select (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as cutoff)
  select m.id,
    (count(*) filter (where x.status in ('assigned', 'change_requested', 'completed', 'changed')
                        and (p_live or x.created_at < c.cutoff)))::int,
    (count(*) filter (where x.status = 'completed' and (p_live or x.updated_at < c.cutoff)))::int,
    (count(*) filter (where x.status = 'changed' and (p_live or x.updated_at < c.cutoff)))::int
  from c, public.members m
  left join public.missions x on x.recipient_id = m.id
  where m.event_id = p_event
  group by m.id
$$;

-- The Santa ranking (for the big reveal): by tasks their person completed, minus tasks changed.
create function private.santa_leaderboard(p_event uuid) returns table (member_id uuid, place int)
language sql stable security definer set search_path = '' as $$
  select m.id,
    (row_number() over (order by
      greatest((select count(*) from public.missions x where x.giver_id = m.id and x.status = 'completed')
             - (select count(*) from public.missions x where x.giver_id = m.id and x.status = 'changed'), 0) desc,
      (select count(*) from public.missions x where x.giver_id = m.id and x.status = 'completed') desc,
      lower(m.display_name), m.id))::int
  from public.members m
  where m.event_id = p_event
$$;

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
  join private.santa_leaderboard(v_event) l on l.member_id = a.giver_id
  where a.event_id = v_event
  order by g.display_name;
end $$;

commit;
