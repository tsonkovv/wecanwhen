-- WCW-158 (brain T-069, App v2 brief 2026-12-19): one founder view of the whole
-- funnel, link created → partner answered → space created → first plan → plan
-- kept → Pro trial → Pro paid. Aggregate only, same rules as
-- 20261214070000_together_counter.sql (WCW-D49): a day, a step name and a number.
-- Additive: three new counter steps; existing rows, steps and views unchanged.
--   first_plan   a device made its first plan (sent once per device, ever)
--   plan_kept    someone said a past plan happened (WCW-159)
--   link_nudged  a Free Together sender re-sent a link nobody answered (WCW-157)
-- Spaces, trials and payments are read from the tables that already record them,
-- as counts per day; no person, space, title or amount leaves the database.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- The funnel per UTC day, last 28 days. Founder-only (SQL editor), like together_funnel.
--   links_made, answered, nudged  Free Together counter
--   shared_spaces                 shared spaces created (synced accounts)
--   first_plans                   devices that made their first plan (counter)
--   plans_kept                    "it happened" taps (counter)
--   trials                        7-day Pro trials started (server)
--   paid                          first paid Pro per space: subscriptions out of
--                                 checkout + lifetime passes, refunds left out
create or replace view private.app_funnel with (security_invoker = true) as
with days as (
  select generate_series((now() at time zone 'utc')::date - 27, (now() at time zone 'utc')::date, interval '1 day')::date as day
), steps as (
  select day,
    sum(n) filter (where step = 'link_made') as links_made,
    sum(n) filter (where step = 'answered') as answered,
    sum(n) filter (where step = 'link_nudged') as nudged,
    sum(n) filter (where step = 'first_plan') as first_plans,
    sum(n) filter (where step = 'plan_kept') as plans_kept
  from public.together_counts group by day
), spaces as (
  select (created_at at time zone 'utc')::date as day, count(*) as n
  from public.spaces where kind <> 'personal' group by 1
), trials as (
  select (started_at at time zone 'utc')::date as day, count(*) as n from private.space_trials group by 1
), paid as (
  select (stripe_created_at at time zone 'utc')::date as day, count(*) as n
  from private.space_subscriptions
  where status in ('active', 'past_due', 'canceled', 'unpaid', 'paused') and revoked_at is null and trial_end is null
  group by 1
  union all
  select (trial_end at time zone 'utc')::date, count(*)
  from private.space_subscriptions
  where trial_end is not null and trial_end <= now() and status in ('active', 'past_due', 'canceled', 'unpaid', 'paused') and revoked_at is null
  group by 1
  union all
  select (paid_at at time zone 'utc')::date, count(*) from private.space_lifetime_passes where revoked_at is null group by 1
)
select d.day,
  coalesce(s.links_made, 0) as links_made,
  coalesce(s.answered, 0) as answered,
  coalesce(s.nudged, 0) as nudged,
  coalesce((select n from spaces where spaces.day = d.day), 0) as shared_spaces,
  coalesce(s.first_plans, 0) as first_plans,
  coalesce(s.plans_kept, 0) as plans_kept,
  coalesce((select n from trials where trials.day = d.day), 0) as trials,
  coalesce((select sum(n) from paid where paid.day = d.day), 0) as paid
from days d left join steps s on s.day = d.day
order by d.day desc;
revoke all on private.app_funnel from public, anon, authenticated;
