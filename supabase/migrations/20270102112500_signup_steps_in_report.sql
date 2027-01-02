-- WCW-105: the sign-up steps in the weekly funnel. Same rules as 20261214070000_together_counter.sql (WCW-D49):
-- numbers, never people.
--
-- What was wrong: signups_started counted only signup_cta, the "Create your free account" tap on the landing. That
-- button went when the landing was rebuilt in December, so a week could show a finished sign-up and none started.
-- The button in its place, "Start free", is counted as plan_free, which the funnel did not read. signup_code_sent
-- and signup_space were counted and not shown either.
--
-- What changes, in what is read only (nothing new is counted, no data changes):
--   1. signups_started adds signup_cta and plan_free: both are a tap on the website's button for a free account.
--   2. private.funnel_weekly gets signup_codes (signup_code_sent) and signup_spaces (signup_space) as its last two
--      columns. private.funnel_export() returns them with the rest of each week; its body is the same as before.
--
-- To roll back: a view cannot lose columns in place, so run `drop view private.funnel_weekly;`, then the
-- "create or replace view private.funnel_weekly" statement and its revoke from 20261220110000_full_funnel.sql.
-- The function needs no change.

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
    sum(n) filter (where step in ('signup_cta', 'plan_free')) as signups_started,
    sum(n) filter (where step = 'signup_done') as signups,
    sum(n) filter (where step = 'pricing_view') as pricing_views,
    sum(n) filter (where step = 'checkout_view') as checkout_views,
    sum(n) filter (where step = 'sunday_shown') as sunday_shown,
    sum(n) filter (where step = 'sunday_planned') as sunday_planned,
    sum(n) filter (where step = 'rota_saved') as rota_saved,
    sum(n) filter (where step = 'rota_autofilled') as rota_autofilled,
    sum(n) filter (where step = 'plan_rescued') as plans_rescued,
    sum(n) filter (where step = 'signup_code_sent') as signup_codes,
    sum(n) filter (where step = 'signup_space') as signup_spaces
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
  round(paid.n::numeric / nullif(tr.n, 0), 3) as paid_per_trial,
  coalesce(c.signup_codes, 0) as signup_codes,
  coalesce(c.signup_spaces, 0) as signup_spaces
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
