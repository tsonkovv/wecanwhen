-- WCW-224 / WCW-D137: long-term reminders (car insurance, a yearly check-up). Additive only.
--
-- 1. public.tasks.remind      null = an ordinary to-do. Otherwise {"days": 30} (comes up this many days
--                             before due_on), with optional "about" (its picture), "last" (when it was
--                             last done) and "later" (put off until). Row access is that of the to-do.
-- 2. notification_prefs.reminders   the switch for their alerts, on by default. The alerts are part of
--                             Pro (Plamen, 24 Dec); the reminders themselves are free for everyone.
-- 3. The alert queue and the per-type counts know the new kind ('remind') and type ('reminders').
-- 4. private.push_scan() also queues reminders; private.push_on_task() links to their page. Both are
--    otherwise as in 20261215043000_push_notifications.sql.
-- 5. private.stamp_task_who() (20261215194500_task_activity.sql) knows that a new lead is a change.
--
-- The sender (push-send) has to know the kind before it can word it: deploy it straight after this.

alter table public.tasks add column if not exists remind jsonb;
alter table public.tasks drop constraint if exists tasks_remind_shape;
alter table public.tasks add constraint tasks_remind_shape check (
  remind is null or case
    when jsonb_typeof(remind) <> 'object' or pg_column_size(remind) > 512 then false
    when jsonb_typeof(remind -> 'days') is distinct from 'number' then false
    else (remind ->> 'days')::numeric between 0 and 366 and (remind ->> 'days')::numeric % 1 = 0
  end
);
comment on column public.tasks.remind is 'Long-term reminder (WCW-224): days before due_on it comes up; null = ordinary to-do.';
create index if not exists tasks_remind_due_idx on public.tasks (due_on)
  where remind is not null and not done and deleted_at is null;

alter table public.notification_prefs add column if not exists reminders boolean not null default true;

alter table private.push_queue drop constraint if exists push_queue_kind_check;
alter table private.push_queue add constraint push_queue_kind_check check (kind in
  ('plan_soon', 'poll_new', 'poll_closing', 'whos_in', 'task_assigned', 'task_due', 'groceries', 'together', 'remind'));

alter table private.notify_counts drop constraint if exists notify_counts_type_check;
alter table private.notify_counts add constraint notify_counts_type_check check (type in
  ('plans', 'polls', 'whos_in', 'tasks', 'groceries', 'together', 'reminders'));

create or replace function private.notify_count_many(p_types text[], p_what text) returns void
language sql security definer set search_path = '' as $$
  insert into private.notify_counts as c (day, type, what, n)
  select (now() at time zone 'utc')::date, t, p_what, 1
    from unnest(p_types) t
   where t in ('plans', 'polls', 'whos_in', 'tasks', 'groceries', 'together', 'reminders')
     and p_what in ('sent', 'capped')
  on conflict (day, type, what) do update set n = c.n + 1;
$$;
revoke execute on function private.notify_count_many(text[], text) from public, anon, authenticated;
grant execute on function private.notify_count_many(text[], text) to service_role;

create or replace function public.count_notify(p_type text, p_what text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('plans', 'polls', 'whos_in', 'tasks', 'groceries', 'together', 'reminders')
     or p_what is null or p_what not in ('open', 'action', 'optout', 'optin') then
    raise exception 'unknown count' using errcode = '22023';
  end if;
  insert into private.notify_counts as c (day, type, what, n)
  values ((now() at time zone 'utc')::date, p_type, p_what, 1)
  on conflict (day, type, what) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_notify(text, text) from public, anon;
grant execute on function public.count_notify(text, text) to authenticated;

-- Who last changed it: how early it comes up is something a person sets, so that counts. Putting it
-- off and the day it was last done don't, like a tick. The rest is as it was.
create or replace function private.stamp_task_who() returns trigger
language plpgsql set search_path = '' as $$
declare me uuid := private.my_member(new.space_id);
declare finished boolean;
declare turn boolean;
begin
  if tg_op = 'INSERT' then
    if new.done or new.done_at is not null then new.done_by := me; new.done_at := private.device_time(new.done_at);
    else new.done_by := null; new.done_at := null; end if;
    new.edited_by := null; new.edited_at := null;
    return new;
  end if;
  finished := (new.done and not old.done) or (new.done_at is not null and (old.done_at is null or new.done_at > old.done_at));
  turn := finished or new.done_at is distinct from old.done_at or new.done is distinct from old.done;
  if finished then
    new.done_by := me; new.done_at := private.device_time(new.done_at);
  elsif new.done_at is null or (not new.done and old.done and new.done_at is not distinct from old.done_at) then
    new.done_by := null; new.done_at := null;
  elsif new.done_at < old.done_at then
    new.done_by := null; new.done_at := greatest(new.done_at, now() - interval '30 days');
  else
    new.done_by := old.done_by; new.done_at := old.done_at;
  end if;
  if (new.title, new.kind, new.due_time, new.minutes, new.place, new.note, new.is_private, new.repeat, new.remind - 'later' - 'last')
       is distinct from (old.title, old.kind, old.due_time, old.minutes, old.place, old.note, old.is_private, old.repeat, old.remind - 'later' - 'last')
     or (not turn and (new.due_on, new.assignee_id) is distinct from (old.due_on, old.assignee_id)) then
    new.edited_by := me; new.edited_at := private.device_time(new.edited_at);
  else
    new.edited_by := old.edited_by; new.edited_at := old.edited_at;
  end if;
  return new;
end $$;
revoke execute on function private.stamp_task_who() from public, anon, authenticated;

create or replace function private.push_on_task() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); target uuid; actor uuid := coalesce((select auth.uid()), new.created_by);
begin
  if new.assignee_id is null or new.done or new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.assignee_id is not distinct from new.assignee_id then return new; end if;
  select user_id into target from public.space_members where id = new.assignee_id;
  if target is null or target = actor then return new; end if;
  if coalesce((j ->> 'is_private')::boolean, false) and target is distinct from new.created_by then return new; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = target) then return new; end if;
  perform private.push_enqueue(target, 'task_assigned', new.id || ':' || new.assignee_id, new.space_id, new.title,
    -- a long-term reminder says how far off its date is, counted when it is sent; a weekday and an hour would read as this week
    case when new.remind is not null then coalesce(new.due_on::text, '') else '' end,
    case when new.due_on is null or new.remind is not null then null
         else (new.due_on + coalesce((j ->> 'due_time')::time, '09:00'::time))::timestamp at time zone
              coalesce((select tz from public.notification_prefs where user_id = target), 'Europe/Prague') end,
    case when new.remind is not null then '/app/reminders?r=' || new.id
         else '/app/space?id=' || new.space_id || '&tab=tasks' end, now(), now() + interval '2 days');
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_task() from public, anon, authenticated;

create or replace function private.push_scan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Plan in about an hour, for everyone in the space except people who said they can't.
  perform private.push_enqueue(a.user_id, 'plan_soon', e.id::text, e.space_id, e.title, '', e.starts_at,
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

  -- Pro: everyone who shares free time in a space is free for 2+ hours in the next week.
  perform private.push_enqueue(a.user_id, 'together', f.space_id || ':' || to_char(now(), 'IYYY-IW'), f.space_id, '', '',
          f.starts_at, '/app/find-time', now(), f.starts_at)
     from (
       select distinct on (c.space_id) c.space_id, c.starts_at
         from public.availability c
         join public.spaces sp on sp.id = c.space_id and sp.kind <> 'personal' and sp.archived_at is null
        where c.deleted_at is null and c.status = 'free'
          and c.starts_at > now() + interval '12 hours' and c.starts_at < now() + interval '7 days'
          and (select count(distinct m.id) from public.space_members m where m.space_id = c.space_id) >= 2
          and not exists (
            select 1 from public.space_members m
             where m.space_id = c.space_id
               and not exists (select 1 from public.availability x
                                where x.space_id = c.space_id and x.member_id = m.id and x.deleted_at is null
                                  and x.status = 'free' and x.starts_at <= c.starts_at
                                  and x.ends_at >= c.starts_at + interval '2 hours'))
        order by c.space_id, c.starts_at
     ) f
     cross join lateral private.push_audience(f.space_id, null) a
    where private.user_has_pro(a.user_id);

  -- Housekeeping: finished rows go after 30 days.
  delete from private.push_queue where done_at is not null and done_at < now() - interval '30 days';
end $$;
revoke execute on function private.push_scan() from public, anon, authenticated;
