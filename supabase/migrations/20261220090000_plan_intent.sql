-- WCW-184 plan intent (Muse P0-2, Plamen 2026-12-20): pricing to checkout, aggregate only (WCW-D49 rules:
-- a day, a step name, a number; no person, space, plan price or device). Additive: nine new counter steps and
-- one founder view. The browser sends these only once PLAN_COUNT_ON (src/lib/domain/planCount.ts) is true,
-- together with its privacy sentence. Keep the step list in step with src/lib/domain/togetherSteps.ts.
--   pricing_view                          the pricing section came into view
--   plan_free / plan_monthly / plan_annual / plan_lifetime   a plan button was tapped
--   intent_gate / intent_signup_done      sign-up screen shown / account made with a paid plan picked
--   checkout_view / intent_checkout_view  "Before you pay" shown to someone who can pay (/ with a carried plan)
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- Founder view: the P0-2 metric per day (last 28 days). payers = spaces that started a paid subscription
-- or bought a lifetime pass that day (from the billing tables, counts only). payers_per_1000_pricing_views
-- uses pricing views as the visitor base: the landing itself is not counted.
create or replace view private.plan_intent_funnel with (security_invoker = true) as
with days as (
  select generate_series((now() at time zone 'utc')::date - 27, (now() at time zone 'utc')::date, interval '1 day')::date as day
), s as (
  select day,
    sum(n) filter (where step = 'pricing_view') as pricing_views,
    sum(n) filter (where step = 'plan_free') as plan_free,
    sum(n) filter (where step = 'plan_monthly') as plan_monthly,
    sum(n) filter (where step = 'plan_annual') as plan_annual,
    sum(n) filter (where step = 'plan_lifetime') as plan_lifetime,
    sum(n) filter (where step = 'signup_cta') as signup_started,
    sum(n) filter (where step = 'signup_done') as signup_completed,
    sum(n) filter (where step = 'intent_gate') as intent_gate,
    sum(n) filter (where step = 'intent_signup_done') as intent_signup_done,
    sum(n) filter (where step = 'checkout_view') as checkout_views,
    sum(n) filter (where step = 'intent_checkout_view') as intent_checkout_views
  from public.together_counts group by day
), p as (
  select day,
    sum(n) filter (where step = 'trial_started') as trials_started,
    sum(n) filter (where step = 'checkout_opened') as checkouts_opened
  from public.pro_counts group by day
), paid as (
  select d::date as day, count(*) as payers from (
    select (coalesce(stripe_created_at, created_at) at time zone 'utc')::date as d from private.space_subscriptions
      where status not in ('incomplete', 'incomplete_expired')
    union all
    select (coalesce(paid_at, created_at) at time zone 'utc')::date from private.space_lifetime_passes
  ) x group by d
)
select d.day,
  coalesce(s.pricing_views, 0) as pricing_views,
  coalesce(s.plan_free, 0) as plan_free,
  coalesce(s.plan_monthly, 0) as plan_monthly,
  coalesce(s.plan_annual, 0) as plan_annual,
  coalesce(s.plan_lifetime, 0) as plan_lifetime,
  coalesce(s.signup_started, 0) as signup_started,
  coalesce(s.signup_completed, 0) as signup_completed,
  round(s.signup_completed::numeric / nullif(s.signup_started, 0), 3) as signup_completion,
  coalesce(s.intent_gate, 0) as intent_gate,
  coalesce(s.intent_signup_done, 0) as intent_signup_done,
  coalesce(s.checkout_views, 0) as checkout_views,
  coalesce(s.intent_checkout_views, 0) as intent_checkout_views,
  coalesce(p.checkouts_opened, 0) as checkouts_opened,
  coalesce(p.trials_started, 0) as trials_started,
  coalesce(paid.payers, 0) as payers,
  round(1000 * paid.payers::numeric / nullif(s.pricing_views, 0), 1) as payers_per_1000_pricing_views
from days d
  left join s on s.day = d.day
  left join p on p.day = d.day
  left join paid on paid.day = d.day
order by d.day desc;
revoke all on private.plan_intent_funnel from public, anon, authenticated;
