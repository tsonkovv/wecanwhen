-- Why somebody asks for another time, and three alert rules that go with it (WCW-260, Wave 1 slice 2 "Low-battery day").
--
-- 1. "Alex has a low battery today": one fixed word on a question that offers a plan another time, and only when whoever asks
--    leaves that ticked. Never words of their own, and never part of an alert (push_on_ask names the plan and who asks).
--    Like the rest of a question it is read by the members of the space, goes with it when it is taken back, and is in the
--    export (export_my_data takes the whole row). It is wiped after 14 days.
-- 2. The alert for a shorter evening says how long ("Alex · 30 min"), and an offer reaches everybody when the person it was
--    for has left the space.
-- 3. Another time needs everybody's yes, as in the app: after one no the others aren't asked about it in the morning.
-- 4. The sleep after a night shift that is marked busy isn't taken for a second night shift, as in the app (domain/recovery.ts).
--
-- Additive: one nullable column with a check, a small index, three functions. No rows change. Older app versions neither read
-- nor send the reason.
-- Rollback: push_on_ask and push_tidy_asks as in 20261230090000_asks.sql, next_together as in
-- 20261226221500_alerts_follow_plans.sql, then: alter table public.asks drop column reason;
alter table public.asks add column reason text
  constraint asks_reason_check check (reason is null or (reason = 'low_battery' and starts_at is not null));
create index asks_reason_idx on public.asks (created_at) where reason is not null;

-- Latest definition: 20261230090000_asks.sql. Change: whoever left, and how long a shorter version is.
create or replace function private.push_on_ask() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; what text; who text; actor uuid := coalesce((select auth.uid()), new.created_by); only_for uuid;
begin
  -- A poll has its own alert (push_on_poll).
  if new.item_kind = 'poll' then return new; end if;
  what := private.ask_subject(new);
  if what is null then return new; end if;
  -- Another time for a plan is for whoever asked about it first.
  if new.starts_at is not null then
    select a.created_by into only_for from public.asks a
     where a.space_id = new.space_id and a.item_kind = 'event' and a.item_ids[1] = new.item_ids[1] and a.starts_at is null and a.id <> new.id
     order by a.created_at limit 1;
    -- That person may have left: then it is for everybody again.
    if only_for = actor or not exists (select 1 from public.space_members m where m.space_id = new.space_id and m.user_id = only_for) then only_for := null; end if;
  end if;
  select display_name into who from public.space_members where space_id = new.space_id and user_id = actor;
  -- The same start and an earlier end: that hour alone would look like the plan itself.
  if exists (select 1 from public.events e where e.id = new.item_ids[1] and e.starts_at = new.starts_at and new.ends_at < e.ends_at) then
    who := concat_ws(' · ', who, round(extract(epoch from new.ends_at - new.starts_at) / 60) || ' min');
  end if;
  for r in select * from private.push_audience(new.space_id, actor) loop
    continue when only_for is not null and r.user_id <> only_for;
    -- Given to one person: that person's to answer. The question says it, so the plain "new for you" goes.
    if new.item_kind = 'task' then
      continue when exists (select 1 from public.tasks t join public.space_members m on m.id = t.assignee_id
                             where t.id = new.item_ids[1] and m.user_id is not null and m.user_id <> actor and m.user_id <> r.user_id);
      -- Unless they switched questions off: then the plain one is all they get.
      delete from private.push_queue where user_id = r.user_id and kind = 'task_assigned' and done_at is null
         and ref = new.item_ids[1] || ':' || r.member_id
         and coalesce((select np.whos_in from public.notification_prefs np where np.user_id = r.user_id), true);
    end if;
    -- Only who has a part in a cost.
    continue when new.item_kind = 'expense' and not exists (select 1 from public.expense_shares s where s.expense_id = new.item_ids[1] and s.member_id = r.member_id)
      and not exists (select 1 from public.expenses x where x.id = new.item_ids[1] and x.paid_by = r.member_id);
    perform private.push_enqueue(r.user_id, 'ask_new', new.id::text, new.space_id, what, coalesce(who, ''), new.starts_at, '/app', now(), now() + interval '2 days');
  end loop;
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_ask() from public, anon, authenticated;

-- Latest definition: 20261230090000_asks.sql. Change: one no settles an offer, and the reason goes after 14 days.
create or replace function private.push_tidy_asks() returns void
language sql security definer set search_path = '' as $$
  delete from private.push_queue q
   where q.kind = 'ask_new' and q.done_at is null
     and not exists (
       select 1 from public.asks a join public.space_members m on m.space_id = a.space_id and m.user_id = q.user_id
        where a.id::text = q.ref and private.ask_subject(a) is not null
          -- they answered it, or somebody else does it or gets it already; another time needs everybody's yes, so one no settles it
          and not exists (select 1 from public.ask_answers x where x.ask_id = a.id
                             and (x.member_id = m.id or (a.item_kind = 'task' and x.answer <> 'no') or (a.item_kind = 'shopping' and x.answer = 'yes')
                               or (a.starts_at is not null and x.answer <> 'yes')))
          and (a.item_kind <> 'event' or case when a.starts_at is null
                -- a plan's yes and no are its "who's in"; an own other time is an answer too
                then not exists (select 1 from public.event_responses r where r.event_id = a.item_ids[1] and r.member_id = m.id)
                 and not exists (select 1 from public.asks o where o.space_id = a.space_id and o.item_kind = 'event' and o.item_ids[1] = a.item_ids[1]
                                    and o.starts_at is not null and o.created_by = q.user_id and o.created_at >= a.created_at)
                -- another time: still ahead, and not the plan's own by now
                else a.starts_at > now()
                 and not exists (select 1 from public.events e where e.id = a.item_ids[1] and e.starts_at = a.starts_at and e.ends_at = a.ends_at) end));
  delete from private.push_queue q
   where q.kind = 'ask_answered' and q.done_at is null
     and not exists (select 1 from public.ask_answers x where q.ref = x.ask_id || ':' || x.member_id || ':' || x.answer);
  -- Why somebody asked is of use while it can be answered. After that nobody needs to know which days were hard.
  update public.asks set reason = null where reason is not null and created_at < now() - interval '14 days';
$$;
revoke execute on function private.push_tidy_asks() from public, anon, authenticated;

-- Latest definition: 20261226221500_alerts_follow_plans.sql. Change: the sleep after a shift.
create or replace function private.next_together(p_space uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  with people as (
    select m.id, coalesce(np.tz, 'Europe/Prague') as tz
      from public.space_members m left join public.notification_prefs np on np.user_id = m.user_id
     where m.space_id = p_space
  ), taken as (
    select x.starts_at, x.ends_at + case when private.is_night_shift(x.starts_at, x.ends_at, p.tz)
             -- the sleep after a shift that somebody marked busy is no second shift
             and not (x.ends_at - x.starts_at = interval '7 hours' and exists (
               select 1 from public.availability n where n.space_id = x.space_id and n.member_id = x.member_id and n.deleted_at is null and n.status = 'busy'
                  and n.ends_at = x.starts_at and private.is_night_shift(n.starts_at, n.ends_at, p.tz)))
           then interval '7 hours' else interval '0' end as ends_at
      from public.availability x join people p on p.id = x.member_id
     where x.space_id = p_space and x.deleted_at is null and x.status = 'busy'
       and x.ends_at > now() and x.starts_at < now() + interval '8 days'
    union all
    select w.at, w.at + make_interval(mins => w.mins)
      from (select (t.due_on + t.due_time) at time zone p.tz as at, coalesce(t.minutes, 60)::int as mins
              from public.tasks t join people p on p.id = t.assignee_id
             where t.space_id = p_space and t.deleted_at is null and not t.done and not t.is_private
               and t.due_on is not null and t.due_time is not null) w
     where w.at > now() - interval '1 day' and w.at < now() + interval '8 days'
    union all
    select e.starts_at, e.ends_at
      from public.events e
     where e.space_id = p_space and e.deleted_at is null and not e.all_day
       and e.ends_at > now() and e.starts_at < now() + interval '8 days'
       and exists (select 1 from people p where not exists (
             select 1 from public.event_responses r where r.event_id = e.id and r.member_id = p.id and r.answer = 'no'))
  ), starts as (
    select x.starts_at as t from public.availability x where x.space_id = p_space and x.deleted_at is null and x.status = 'free'
    union select ends_at from taken
  )
  select min(s.t) from starts s
   where s.t > now() + interval '12 hours' and s.t < now() + interval '7 days'
     and (select count(*) from people) >= 2
     and not exists (select 1 from taken k where k.starts_at < s.t + interval '2 hours' and k.ends_at > s.t)
     and not exists (select 1 from people p where not exists (
           select 1 from public.availability x
            where x.space_id = p_space and x.member_id = p.id and x.deleted_at is null and x.status = 'free'
              and x.starts_at <= s.t and x.ends_at >= s.t + interval '2 hours'))
$$;
revoke execute on function private.next_together(uuid) from public, anon, authenticated;
