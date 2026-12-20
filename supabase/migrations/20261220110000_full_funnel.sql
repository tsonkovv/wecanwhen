-- WCW-186 / WCW-D110 (brain T-080, Muse queue item 4): one weekly funnel, aggregate only.
-- Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never people. Additive:
-- existing rows, steps and views are unchanged.
--
-- 1. Five more counter steps (the browser sends them only once FUNNEL_COUNT_ON is true,
--    src/lib/domain/funnelCount.ts, together with its privacy paragraph):
--      visit           a visit started (first page of a browser tab)
--      plan_made       a new plan was added (every plan, not only the first)
--      sunday_shown    the Sunday minute asked "anything planned this week?"
--      sunday_planned  a plan or poll was started from the Sunday minute
--      rota_saved      a shift pattern was saved or changed
-- 2. public.funnel_segments: the same kind of daily number for seven key steps, split by
--    language, device class (phone / tablet / desktop), channel, UTM medium bucket and campaign
--    tag. Every value is from a fixed list or a short lowercase tag we put in our own links;
--    the browser works them out on the device. No user, space, device id, IP, referrer or time.
-- 3. Founder views (SQL editor only): private.funnel_weekly, private.funnel_weekly_segments
--    (cells under 5 merged), private.space_cohorts (shared spaces per creation week: trial,
--    paid, active in week 2 and week 4), and private.funnel_export() as one JSON document for
--    the weekly export (database owner only).
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- 2. Segmented counter --------------------------------------------------------------------
create table public.funnel_segments (
  day date not null default (now() at time zone 'utc')::date,
  step text not null check (step in ('visit', 'link_made', 'link_opened', 'answered', 'signup_done', 'pricing_view', 'checkout_view')),
  lang text not null check (lang in ('en', 'cs', 'pl', 'uk', 'bg')),
  device text not null check (device in ('phone', 'tablet', 'desktop')),
  channel text not null check (channel in ('direct', 'tiktok', 'instagram', 'facebook', 'reddit', 'youtube', 'search', 'plan', 'card')),
  medium text not null check (medium in ('none', 'paid', 'social', 'email', 'referral', 'other')),
  campaign text not null check (campaign = 'none' or campaign ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  n bigint not null default 0 check (n >= 0),
  primary key (day, step, lang, device, channel, medium, campaign)
);
alter table public.funnel_segments enable row level security;
revoke all on public.funnel_segments from public, anon, authenticated;

create or replace function public.count_funnel_segment(p_step text, p_lang text, p_device text, p_channel text, p_medium text, p_campaign text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The table's checks reject anything outside the lists; say so in one error code.
  begin
    insert into public.funnel_segments as c (day, step, lang, device, channel, medium, campaign, n)
    values ((now() at time zone 'utc')::date, p_step, p_lang, p_device, p_channel, p_medium, p_campaign, 1)
    on conflict (day, step, lang, device, channel, medium, campaign) do update set n = c.n + 1;
  exception when check_violation or not_null_violation then
    raise exception 'unknown segment' using errcode = '22023';
  end;
end $$;
revoke execute on function public.count_funnel_segment(text, text, text, text, text, text) from public;
grant execute on function public.count_funnel_segment(text, text, text, text, text, text) to anon, authenticated;

-- 3. Founder views -----------------------------------------------------------------------
-- The whole funnel per ISO week (Monday, UTC), last 12 weeks. Counter steps are "times it
-- happened", not people. paid = spaces that started a paid subscription or bought a lifetime
-- pass that week (same rule as plan_intent_funnel).
create or replace view private.funnel_weekly with (security_invoker = true) as
with weeks as (
  select generate_series(date_trunc('week', now() at time zone 'utc')::date - 77, date_trunc('week', now() at time zone 'utc')::date, interval '7 days')::date as week
), c as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step = 'visit') as visits,
    sum(n) filter (where step = 'link_made') as links_made,
    sum(n) filter (where step = 'link_opened') as links_opened,
    sum(n) filter (where step = 'answered') as partner_answers,
    sum(n) filter (where step = 'overlap_shown') as overlaps_shown,
    sum(n) filter (where step = 'plan_made') as plans_made,
    sum(n) filter (where step = 'plan_from_overlap') as plans_from_overlap,
    sum(n) filter (where step = 'first_plan') as first_plans,
    sum(n) filter (where step = 'plan_kept') as plans_kept,
    sum(n) filter (where step = 'signup_cta') as signups_started,
    sum(n) filter (where step = 'signup_done') as signups,
    sum(n) filter (where step = 'pricing_view') as pricing_views,
    sum(n) filter (where step = 'checkout_view') as checkout_views,
    sum(n) filter (where step = 'sunday_shown') as sunday_shown,
    sum(n) filter (where step = 'sunday_planned') as sunday_planned,
    sum(n) filter (where step = 'rota_saved') as rota_saved,
    sum(n) filter (where step = 'rota_autofilled') as rota_autofilled,
    sum(n) filter (where step = 'plan_rescued') as plans_rescued
  from public.together_counts group by 1
), p as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step in ('paywall_shown', 'trial_offer_shown')) as paywall_views,
    sum(n) filter (where step = 'checkout_opened') as checkouts_opened
  from public.pro_counts group by 1
), sp as (
  select date_trunc('week', created_at at time zone 'utc')::date as week, count(*) as n
  from public.spaces where kind <> 'personal' group by 1
), tr as (
  select date_trunc('week', started_at at time zone 'utc')::date as week, count(*) as n from private.space_trials group by 1
), paid as (
  select date_trunc('week', d)::date as week, count(*) as n from (
    select stripe_created_at at time zone 'utc' as d from private.space_subscriptions
      where status not in ('incomplete', 'incomplete_expired')
    union all
    select paid_at at time zone 'utc' from private.space_lifetime_passes
  ) x group by 1
), gb as (
  select date_trunc('week', paid_at at time zone 'utc')::date as week, count(*) as n from private.pro_gifts group by 1
), gr as (
  select date_trunc('week', redeemed_at at time zone 'utc')::date as week, count(*) as n
  from private.pro_gifts where redeemed_at is not null group by 1
)
select w.week,
  coalesce(c.visits, 0) as visits,
  coalesce(c.links_made, 0) as links_made,
  coalesce(c.links_opened, 0) as links_opened,
  coalesce(c.partner_answers, 0) as partner_answers,
  coalesce(c.overlaps_shown, 0) as overlaps_shown,
  coalesce(c.plans_made, 0) as plans_made,
  coalesce(c.plans_from_overlap, 0) as plans_from_overlap,
  coalesce(c.first_plans, 0) as first_plans,
  coalesce(c.plans_kept, 0) as plans_kept,
  coalesce(c.signups_started, 0) as signups_started,
  coalesce(c.signups, 0) as signups,
  coalesce(sp.n, 0) as shared_spaces,
  coalesce(c.pricing_views, 0) as pricing_views,
  coalesce(p.paywall_views, 0) as paywall_views,
  coalesce(tr.n, 0) as trials,
  coalesce(c.checkout_views, 0) as checkout_views,
  coalesce(p.checkouts_opened, 0) as checkouts_opened,
  coalesce(paid.n, 0) as paid,
  coalesce(c.sunday_shown, 0) as sunday_shown,
  coalesce(c.sunday_planned, 0) as sunday_planned,
  coalesce(c.rota_saved, 0) as rota_saved,
  coalesce(c.rota_autofilled, 0) as rota_autofilled,
  coalesce(c.plans_rescued, 0) as plans_rescued,
  coalesce(gb.n, 0) as gifts_bought,
  coalesce(gr.n, 0) as gifts_redeemed,
  round(c.partner_answers::numeric / nullif(c.links_opened, 0), 3) as answer_rate,
  round(c.signups::numeric / nullif(c.visits, 0), 3) as visit_to_signup,
  round(paid.n::numeric / nullif(tr.n, 0), 3) as paid_per_trial
from weeks w
  left join c on c.week = w.week
  left join p on p.week = w.week
  left join sp on sp.week = w.week
  left join tr on tr.week = w.week
  left join paid on paid.week = w.week
  left join gb on gb.week = w.week
  left join gr on gr.week = w.week
order by w.week desc;
revoke all on private.funnel_weekly from public, anon, authenticated;

-- Segments per ISO week, last 12 weeks. A cell under 5 is merged into one "(small)" row per
-- week and step, so a rare combination (say Bulgarian + tablet + reddit) never shows on its own.
create or replace view private.funnel_weekly_segments with (security_invoker = true) as
with cells as (
  select date_trunc('week', day)::date as week, step, lang, device, channel, medium, campaign, sum(n) as n
  from public.funnel_segments
  where day >= date_trunc('week', now() at time zone 'utc')::date - 77
  group by 1, 2, 3, 4, 5, 6, 7
)
select week, step, lang, device, channel, medium, campaign, n from cells where n >= 5
union all
select week, step, '(small)', '(small)', '(small)', '(small)', '(small)', sum(n) from cells where n < 5 group by week, step
order by 1 desc, 2, 8 desc;
revoke all on private.funnel_weekly_segments from public, anon, authenticated;

-- Cohorts: shared spaces by creation week (last 12), and how many of them started a trial within
-- 14 days, paid within 28 days, and had any change in days 7-13 (week 2) or 21-27 (week 4).
-- A cohort younger than 28 days is still open.
create or replace view private.space_cohorts with (security_invoker = true) as
with sp as (
  select id, created_at from public.spaces
  where kind <> 'personal' and created_at >= date_trunc('week', now()) - interval '11 weeks'
), activity as (
  select space_id, updated_at from public.events
  union all select space_id, updated_at from public.availability
  union all select space_id, updated_at from public.tasks
  union all select space_id, updated_at from public.shopping_items
  union all select space_id, updated_at from public.polls
), flags as (
  select sp.id, sp.created_at,
    exists (select 1 from private.space_trials t where t.space_id = sp.id and t.started_at < sp.created_at + interval '14 days') as trialled,
    (exists (select 1 from private.space_subscriptions s where s.space_id = sp.id and s.status not in ('incomplete', 'incomplete_expired') and s.stripe_created_at < sp.created_at + interval '28 days')
      or exists (select 1 from private.space_lifetime_passes l where l.space_id = sp.id and l.paid_at < sp.created_at + interval '28 days')) as paid,
    exists (select 1 from activity a where a.space_id = sp.id and a.updated_at >= sp.created_at + interval '7 days' and a.updated_at < sp.created_at + interval '14 days') as active_w2,
    exists (select 1 from activity a where a.space_id = sp.id and a.updated_at >= sp.created_at + interval '21 days' and a.updated_at < sp.created_at + interval '28 days') as active_w4
  from sp
)
select date_trunc('week', created_at at time zone 'utc')::date as cohort_week,
  count(*) as spaces,
  count(*) filter (where trialled) as trial_14d,
  count(*) filter (where paid) as paid_28d,
  count(*) filter (where active_w2) as active_week2,
  count(*) filter (where active_w4) as active_week4,
  bool_or(created_at > now() - interval '28 days') as still_open
from flags
group by 1
order by 1 desc;
revoke all on private.space_cohorts from public, anon, authenticated;

-- One JSON document for the weekly export: totals, segments (small cells merged) and cohorts.
-- Counts only. Run by the database owner: the founder in the SQL editor, or the weekly export job
-- (brain repo, same SUPABASE_DB_URL secret as the nightly backup) once Plamen turns it on.
create or replace function private.funnel_export(p_weeks int default 8)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'generated_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI"Z"'),
    'weeks', least(greatest(coalesce(p_weeks, 8), 1), 12),
    'funnel', coalesce((select jsonb_agg(to_jsonb(f) order by f.week desc) from private.funnel_weekly f
      where f.week > date_trunc('week', now() at time zone 'utc')::date - 7 * least(greatest(coalesce(p_weeks, 8), 1), 12)), '[]'::jsonb),
    'segments', coalesce((select jsonb_agg(to_jsonb(s)) from private.funnel_weekly_segments s
      where s.week > date_trunc('week', now() at time zone 'utc')::date - 7 * least(greatest(coalesce(p_weeks, 8), 1), 12)), '[]'::jsonb),
    'cohorts', coalesce((select jsonb_agg(to_jsonb(c) order by c.cohort_week desc) from private.space_cohorts c), '[]'::jsonb)
  )
$$;
revoke all on function private.funnel_export(int) from public, anon, authenticated;
