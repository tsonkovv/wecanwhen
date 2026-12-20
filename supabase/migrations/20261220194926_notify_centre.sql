-- WCW-203 (Muse queue item 12): notification preference centre. Additive only.
--
-- 1. public.notification_prefs gets three choices (existing rows keep today's behaviour):
--      max_per_day  1–5, default 5 (the old fixed cap). Free for everyone: fewer is always allowed.
--      sleep_aware  Follow my sleep, default off. With Pro (WCW-D66 own quiet hours; switch
--                   SLEEP_AWARE_FREE in supabase/functions/_shared/notify.ts).
--      quiet_days   {"2026-12-21": [["08:00","15:00"]]}: quiet stretches after the person's own
--                   night shifts for the next two weeks, written by the app. Clock times only:
--                   no shift names, nobody else's times. Capped at 4 KB.
-- 2. private.notify_counts: per day, per type (plans, polls, whos_in, tasks, groceries, together),
--    how many were sent, cut by the person's own daily limit, opened, acted on (a plan, vote,
--    answer or to-do within 15 minutes of opening), switched off and switched on. Numbers only,
--    never people (same rule as together_counts, WCW-D49). Sent/capped come from push-send;
--    the rest from the app through public.count_notify (signed-in people only, FUNNEL_COUNT_ON).
-- 3. private.notify_weekly (SQL editor only): action rate and opt-out rate per type per week.
--    Kill rule (Muse item 12): a type with action rate under 10 %, or an opt-out spike → switch
--    that type off by default or redesign it.

alter table public.notification_prefs
  add column if not exists max_per_day smallint not null default 5 check (max_per_day between 1 and 5),
  add column if not exists sleep_aware boolean not null default false,
  add column if not exists quiet_days jsonb not null default '{}'::jsonb
    check (jsonb_typeof(quiet_days) = 'object' and pg_column_size(quiet_days) <= 4096);

create table if not exists private.notify_counts (
  day date not null,
  type text not null check (type in ('plans', 'polls', 'whos_in', 'tasks', 'groceries', 'together')),
  what text not null check (what in ('sent', 'capped', 'open', 'action', 'optout', 'optin')),
  n integer not null default 0,
  primary key (day, type, what)
);
revoke all on private.notify_counts from public, anon, authenticated;

-- Sender side (push-send runs as service_role).
create or replace function private.notify_count_many(p_types text[], p_what text) returns void
language sql security definer set search_path = '' as $$
  insert into private.notify_counts as c (day, type, what, n)
  select (now() at time zone 'utc')::date, t, p_what, 1
    from unnest(p_types) t
   where t in ('plans', 'polls', 'whos_in', 'tasks', 'groceries', 'together')
     and p_what in ('sent', 'capped')
  on conflict (day, type, what) do update set n = c.n + 1;
$$;
revoke execute on function private.notify_count_many(text[], text) from public, anon, authenticated;
grant execute on function private.notify_count_many(text[], text) to service_role;

-- App side: opened, acted on, switched off or on. Signed-in people only (alerts need an account).
create or replace function public.count_notify(p_type text, p_what text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('plans', 'polls', 'whos_in', 'tasks', 'groceries', 'together')
     or p_what is null or p_what not in ('open', 'action', 'optout', 'optin') then
    raise exception 'unknown count' using errcode = '22023';
  end if;
  insert into private.notify_counts as c (day, type, what, n)
  values ((now() at time zone 'utc')::date, p_type, p_what, 1)
  on conflict (day, type, what) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_notify(text, text) from public, anon;
grant execute on function public.count_notify(text, text) to authenticated;

create or replace view private.notify_weekly with (security_invoker = true) as
select date_trunc('week', day)::date as week, type,
  coalesce(sum(n) filter (where what = 'sent'), 0) as sent,
  coalesce(sum(n) filter (where what = 'capped'), 0) as capped,
  coalesce(sum(n) filter (where what = 'open'), 0) as opened,
  coalesce(sum(n) filter (where what = 'action'), 0) as acted,
  coalesce(sum(n) filter (where what = 'optout'), 0) as opt_outs,
  coalesce(sum(n) filter (where what = 'optin'), 0) as opt_ins,
  round(coalesce(sum(n) filter (where what = 'open'), 0)::numeric / nullif(sum(n) filter (where what = 'sent'), 0), 4) as open_rate,
  round(coalesce(sum(n) filter (where what = 'action'), 0)::numeric / nullif(sum(n) filter (where what = 'sent'), 0), 4) as action_rate,
  round(coalesce(sum(n) filter (where what = 'optout'), 0)::numeric / nullif(sum(n) filter (where what = 'sent'), 0), 4) as optout_rate
from private.notify_counts
group by 1, 2;
revoke all on private.notify_weekly from public, anon, authenticated;
