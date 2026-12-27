-- The alerts follow the same rule as the app (WCW-252, WCW-D157).
--
-- 1. "You're all free" looked only at hours marked free. It announced an evening that was already planned,
--    hours somebody had marked busy as well or had a to-do in, and the sleep after a night shift; the app
--    leaves all of them out (src/lib/plan.ts, src/lib/domain/recovery.ts). Now private.next_together does too.
--    It waits for the daily round-up, so it is looked at again until then: an evening planned meanwhile is not
--    announced.
-- 2. The reminder an hour before a plan was keyed by the plan alone, so a plan moved after it was queued kept
--    the old hour and one moved after it was sent was never announced again.
-- Changes functions, and the key of the reminders in the queue (private.push_queue), so that none goes out
-- twice; no table, nothing a person wrote. Applying it twice is safe.
-- Rollback: run private.push_scan from 20261224151500_reminders.sql again.

-- The key of the reminder for a plan at the hour it starts now.
create or replace function private.plan_soon_ref(p_event uuid, p_starts timestamptz) returns text
language sql immutable set search_path = '' as $$ select p_event::text || ':' || extract(epoch from p_starts)::bigint $$;
revoke execute on function private.plan_soon_ref(uuid, timestamptz) from public, anon, authenticated;

update private.push_queue set ref = private.plan_soon_ref(ref::uuid, at)
 where kind = 'plan_soon' and position(':' in ref) = 0 and at is not null;

-- Busy hours that are a night shift: 5 to 16 hours long, over 02:00 to 04:00 on that person's clock (isNightShift).
create or replace function private.is_night_shift(p_from timestamptz, p_to timestamptz, p_tz text) returns boolean
language sql stable set search_path = '' as $$
  select p_to - p_from between interval '5 hours' and interval '16 hours'
     and exists (select 1 from generate_series(p_from, p_to - interval '1 second', interval '1 hour') g
                  where extract(hour from g at time zone p_tz) in (2, 3))
$$;
revoke execute on function private.is_night_shift(timestamptz, timestamptz, text) from public, anon, authenticated;

-- The next time that begins from 12 hours to a week ahead (one that runs already is no news) and for which
-- everybody in the space is free for two hours: marked free,
-- not marked busy, without a to-do at that time (one hour unless it says how long; private ones are not looked
-- at), not asleep after a night shift (7 hours, RECOVERY_MS) and without a plan in this space that somebody
-- still comes to. Null when there is none. Plans in other spaces are not looked at: an alert must not
-- tell one space about another.
create or replace function private.next_together(p_space uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  with people as (
    select m.id, coalesce(np.tz, 'Europe/Prague') as tz
      from public.space_members m left join public.notification_prefs np on np.user_id = m.user_id
     where m.space_id = p_space
  ), taken as (
    select x.starts_at, x.ends_at + case when private.is_night_shift(x.starts_at, x.ends_at, p.tz) then interval '7 hours' else interval '0' end as ends_at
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

create or replace function private.push_scan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Plan in about an hour, for everyone in the space except people who said they can't. The start is part of
  -- the key, so a plan that was moved is announced again; what still waits for the old hour, or for a plan
  -- that is gone, is dropped (WCW-252).
  delete from private.push_queue q
   where q.kind = 'plan_soon' and q.done_at is null
     and not exists (select 1 from public.events e where e.deleted_at is null and q.ref = private.plan_soon_ref(e.id, e.starts_at));
  perform private.push_enqueue(a.user_id, 'plan_soon', private.plan_soon_ref(e.id, e.starts_at), e.space_id, e.title, '', e.starts_at,
          '/app/calendar', e.starts_at - interval '60 minutes', e.starts_at)
     from public.events e
     cross join lateral private.push_audience(e.space_id, null) a
    where e.deleted_at is null and not e.all_day
      and e.starts_at > now() and e.starts_at <= now() + interval '65 minutes'
      and not exists (select 1 from public.event_responses r where r.event_id = e.id and r.member_id = a.member_id and r.answer = 'no');

  -- Poll closing today or tomorrow and you haven't voted.
  perform private.push_enqueue(a.user_id, 'poll_closing', p.id::text, p.space_id, p.question,
          case when p.closes_on <= (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date then 'today' else 'tomorrow' end,
          null, '/app/space?id=' || p.space_id || '&tab=polls', now(), (p.closes_on + 1)::timestamptz)
     from public.polls p
     cross join lateral private.push_audience(p.space_id, null) a
     left join public.notification_prefs np on np.user_id = a.user_id
    where p.deleted_at is null and p.confirmed_option_id is null and p.closes_on is not null
      and p.closes_on between (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date
                          and (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date + 1
      and not exists (select 1 from public.poll_votes v join public.poll_options o on o.id = v.option_id
                       where o.poll_id = p.id and v.member_id = a.member_id);

  -- Pro: your to-dos due today (round-up). Private ones only for their creator.
  perform private.push_enqueue(m.user_id, 'task_due', t.id || ':' || t.due_on, t.space_id, t.title, '',
          case when (to_jsonb(t) ->> 'due_time') is null then null
               else (t.due_on + (to_jsonb(t) ->> 'due_time')::time)::timestamp at time zone coalesce(np.tz, 'Europe/Prague') end,
          '/app/space?id=' || t.space_id || '&tab=tasks', now(), (t.due_on + 1)::timestamptz)
     from public.tasks t
     join public.space_members m on m.id = t.assignee_id and m.user_id is not null
     left join public.notification_prefs np on np.user_id = m.user_id
    where t.deleted_at is null and not t.done and t.due_on is not null
      and t.remind is null -- these have their own alert below
      and t.due_on = (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date
      and (not coalesce((to_jsonb(t) ->> 'is_private')::boolean, false) or t.created_by = m.user_id)
      and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
      and private.user_has_pro(m.user_id);

  -- Pro: long-term reminders (WCW-224), from 09:00 on the person's own clock: the day one comes up,
  -- a week before its date when it came up long before that, and on the day. For the one it is given
  -- to, or everyone in the space when that is nobody with an account. Private ones only for their
  -- creator. Not when it was added today, and not to whoever changed it today after 09:00: they know.
  -- One still waiting out quiet hours goes first when it was done, put off or changed in between.
  delete from private.push_queue q
   where q.kind = 'remind' and q.done_at is null
     and not exists (
       select 1 from public.tasks t
        where t.id::text = split_part(q.ref, ':', 1) and t.due_on::text = split_part(q.ref, ':', 2)
          and t.remind is not null and t.deleted_at is null and not t.done
          and (not t.is_private or t.created_by = q.user_id)
          and (split_part(q.ref, ':', 3) = split_part(q.ref, ':', 2)
               or ((t.due_on - (t.remind ->> 'days')::numeric::int)::text <= split_part(q.ref, ':', 3)
                   and coalesce(t.remind ->> 'later', '') <= split_part(q.ref, ':', 3))));
  perform private.push_enqueue(a.user_id, 'remind', t.id || ':' || t.due_on || ':' || c.today, t.space_id, t.title,
          t.due_on::text, null, '/app/reminders?r=' || t.id, now(), (c.today + 1)::timestamp at time zone c.tz)
     from public.tasks t
     join public.spaces sp on sp.id = t.space_id and sp.archived_at is null
     cross join lateral private.push_audience(t.space_id, null) a
     left join public.notification_prefs np on np.user_id = a.user_id
     cross join lateral (select coalesce(np.tz, 'Europe/Prague') as tz,
                                (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date as today,
                                (now() at time zone coalesce(np.tz, 'Europe/Prague'))::time as clock) c
     cross join lateral (select (t.remind ->> 'days')::numeric::int as days,
                                coalesce(t.remind ->> 'later', '') as later) r
    where t.remind is not null and t.deleted_at is null and not t.done
      and t.due_on between current_date - 1 and current_date + 368
      and c.clock >= '09:00' and c.today <= t.due_on
      and (c.today = t.due_on
           or (c.today = t.due_on - r.days and r.later <= c.today::text)
           or (c.today::text = r.later and c.today > t.due_on - r.days) -- a leftover from before its last turn says nothing
           or (c.today = t.due_on - 7 and r.days >= 14 and r.later <= c.today::text))
      and (t.created_at at time zone c.tz)::date < c.today
      and not coalesce(t.edited_by = a.member_id and (t.edited_at at time zone c.tz) >= c.today + '09:00'::time, false)
      and (not t.is_private or t.created_by = a.user_id)
      and (t.assignee_id is null or t.assignee_id = a.member_id
           or not exists (select 1 from public.space_members m where m.id = t.assignee_id and m.user_id is not null))
      and private.user_has_pro(a.user_id);

  -- Pro: a nudge once a week when a shared list has 3 or more things on it.
  perform private.push_enqueue(a.user_id, 'groceries', g.space_id || ':' || to_char(now(), 'IYYY-IW'), g.space_id, '', g.n::text,
          null, '/app/space?id=' || g.space_id || '&tab=shopping', now(), now() + interval '2 days')
     from (select space_id, count(*) as n from public.shopping_items
            where deleted_at is null and not done group by space_id having count(*) >= 3) g
     join public.spaces sp on sp.id = g.space_id and sp.kind <> 'personal' and sp.archived_at is null
     cross join lateral private.push_audience(g.space_id, null) a
    where private.user_has_pro(a.user_id);

  -- Pro: everyone who shares free time in a space is free for 2+ hours in the next week, by the rule the app
  -- itself follows (private.next_together, WCW-252). What waits for the round-up with another hour is dropped.
  delete from private.push_queue q
   where q.kind = 'together' and q.done_at is null and q.at is distinct from private.next_together(q.space_id);
  perform private.push_enqueue(a.user_id, 'together', f.space_id || ':' || to_char(now(), 'IYYY-IW'), f.space_id, '', '',
          f.starts_at, '/app/find-time', now(), f.starts_at)
     from (
       select sp.id as space_id, private.next_together(sp.id) as starts_at
         from public.spaces sp
        where sp.kind <> 'personal' and sp.archived_at is null
          and exists (select 1 from public.availability c
                       where c.space_id = sp.id and c.deleted_at is null and c.status = 'free'
                         and c.ends_at > now() + interval '12 hours' and c.starts_at < now() + interval '7 days')
     ) f
     cross join lateral private.push_audience(f.space_id, null) a
    where f.starts_at is not null and private.user_has_pro(a.user_id);

  -- Housekeeping: finished rows go after 30 days.
  delete from private.push_queue where done_at is not null and done_at < now() - interval '30 days';
end $$;
revoke execute on function private.push_scan() from public, anon, authenticated;
