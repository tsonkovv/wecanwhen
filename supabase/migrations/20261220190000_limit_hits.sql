-- WCW-201 / WCW-D120 (Muse queue item 10, metered-limits spec PR 1, product/METERED-LIMITS-SPEC.md §5):
-- count every time a Free limit is hit, and get the counters ready for the third-space Pro offer (WCW-202).
-- Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never people. Expand-only:
-- existing rows, steps and views are unchanged.
--
-- 1. Two more aggregate counter steps (sent only while FUNNEL_COUNT_ON, at most once per page load):
--      limit_hit_space_cap   "New space" tapped while you already run the 2 Free shared spaces
--      limit_hit_member_cap  a person could not be added because the Free space is full
-- 2. Pro counter steps for the new space_cap offer: shown / started / dismissed, and opened
--    checkouts with ?from=space_cap. Lists = 20261220124500_gift_moments.sql plus the new names.
-- 3. private.limit_hits_weekly (SQL editor only): hits per ISO week and cap, plus the space_cap
--    offer funnel. Revisit rule (D120 M1): 500 hits in total or 8 weeks, whichever comes first.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts and PRO_STEPS in
-- src/lib/domain/proExperiment.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

alter table public.pro_counts drop constraint if exists pro_counts_step_check;
alter table public.pro_counts add constraint pro_counts_step_check check (step in (
  'paywall_shown', 'see_pro_tapped', 'trial_offer_shown', 'trial_started',
  'trial_ending_shown', 'trial_ended_shown', 'checkout_opened',
  'moment_welcome_shown', 'moment_joined_shown', 'moment_open_shown',
  'moment_trial_ending_shown', 'moment_trial_ended_shown',
  'moment_welcome_started', 'moment_joined_started', 'moment_open_started',
  'pro_chip_tapped',
  'moment_kept_shown', 'moment_rota_shown', 'moment_sunday_shown', 'moment_limit_shown',
  'moment_kept_started', 'moment_rota_started', 'moment_sunday_started', 'moment_limit_started',
  'moment_welcome_dismissed', 'moment_joined_dismissed', 'moment_open_dismissed',
  'moment_trial_ending_dismissed', 'moment_trial_ended_dismissed',
  'moment_kept_dismissed', 'moment_rota_dismissed', 'moment_sunday_dismissed', 'moment_limit_dismissed',
  'moment_gift_ending_shown', 'moment_gift_ended_shown', 'moment_gift_ending_dismissed', 'moment_gift_ended_dismissed',
  'moment_space_cap_shown', 'moment_space_cap_started', 'moment_space_cap_dismissed'));

create or replace function public.count_pro_step(p_variant text, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not (select enabled from private.pro_experiment) then return; end if;
  if p_variant is null or p_variant not in ('paywall', 'trial')
     or p_step is null or p_step not in ('paywall_shown', 'see_pro_tapped', 'trial_offer_shown',
                                         'trial_ending_shown', 'trial_ended_shown', 'checkout_opened',
                                         'moment_welcome_shown', 'moment_joined_shown', 'moment_open_shown',
                                         'moment_trial_ending_shown', 'moment_trial_ended_shown',
                                         'moment_welcome_started', 'moment_joined_started', 'moment_open_started',
                                         'pro_chip_tapped',
                                         'moment_kept_shown', 'moment_rota_shown', 'moment_sunday_shown', 'moment_limit_shown',
                                         'moment_kept_started', 'moment_rota_started', 'moment_sunday_started', 'moment_limit_started',
                                         'moment_welcome_dismissed', 'moment_joined_dismissed', 'moment_open_dismissed',
                                         'moment_trial_ending_dismissed', 'moment_trial_ended_dismissed',
                                         'moment_kept_dismissed', 'moment_rota_dismissed', 'moment_sunday_dismissed', 'moment_limit_dismissed',
                                         'moment_gift_ending_shown', 'moment_gift_ended_shown', 'moment_gift_ending_dismissed', 'moment_gift_ended_dismissed',
                                         'moment_space_cap_shown', 'moment_space_cap_started', 'moment_space_cap_dismissed') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  perform private.bump_pro_count(p_variant, p_step);
end $$;
revoke execute on function public.count_pro_step(text, text) from public, anon;
grant execute on function public.count_pro_step(text, text) to authenticated;

alter table public.pro_checkout_moments drop constraint if exists pro_checkout_moments_moment_check;
alter table public.pro_checkout_moments add constraint pro_checkout_moments_moment_check check (moment in (
  'direct', 'exit', 'welcome', 'joined', 'open', 'trial_ending', 'trial_ended', 'chip',
  'kept', 'rota', 'sunday', 'limit', 'gift_ended', 'space_cap'));

create or replace function public.count_checkout_opened(p_space uuid, p_moment text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_space is null or not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_moment is null or p_moment not in ('direct', 'exit', 'welcome', 'joined', 'open', 'trial_ending', 'trial_ended', 'chip',
  'kept', 'rota', 'sunday', 'limit', 'gift_ended', 'space_cap') then
    raise exception 'unknown moment' using errcode = '22023';
  end if;
  select variant into v from private.space_pro_variant where space_id = p_space;
  insert into public.pro_checkout_moments as c (day, variant, moment, n)
  values ((now() at time zone 'utc')::date, coalesce(v, 'trial'), p_moment, 1)
  on conflict (day, variant, moment) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_checkout_opened(uuid, text) from public, anon;
grant execute on function public.count_checkout_opened(uuid, text) to authenticated;

-- The per-moment view gains space_cap.
create or replace view private.pro_triggers with (security_invoker = true) as
with t(trigger) as (values ('kept'), ('rota'), ('sunday'), ('limit'), ('space_cap'), ('welcome'), ('joined'), ('open'), ('trial_ending'), ('trial_ended'), ('gift_ending'), ('gift_ended')),
steps as (
  select day, step, n from public.pro_counts where step like 'moment\_%'
)
select c.day, t.trigger,
  sum(c.n) filter (where c.step = 'moment_' || t.trigger || '_shown')     as paywall_view,
  sum(c.n) filter (where c.step = 'moment_' || t.trigger || '_dismissed') as dismiss,
  sum(c.n) filter (where c.step = 'moment_' || t.trigger || '_started')   as trial_start,
  (select sum(m.n) from public.pro_checkout_moments m where m.day = c.day and m.moment = t.trigger) as checkout_opened
from t join steps c on c.step in ('moment_' || t.trigger || '_shown', 'moment_' || t.trigger || '_dismissed', 'moment_' || t.trigger || '_started')
group by c.day, t.trigger;
revoke all on private.pro_triggers from public, anon, authenticated;

-- Founder view (SQL editor only): limit hits per ISO week, and what the two offers did with them.
create or replace view private.limit_hits_weekly with (security_invoker = true) as
with w as (
  select date_trunc('week', day)::date as week, step, sum(n) as n from public.together_counts
  where step in ('limit_hit_space_cap', 'limit_hit_member_cap') group by 1, 2
), p as (
  select date_trunc('week', day)::date as week, step, sum(n) as n from public.pro_counts
  where step in ('moment_space_cap_shown', 'moment_space_cap_started', 'moment_limit_shown', 'moment_limit_started') group by 1, 2
), c as (
  select date_trunc('week', day)::date as week, moment, sum(n) as n from public.pro_checkout_moments
  where moment in ('space_cap', 'limit') group by 1, 2
), weeks as (select week from w union select week from p union select week from c)
select weeks.week,
  coalesce((select n from w where w.week = weeks.week and w.step = 'limit_hit_space_cap'), 0) as space_cap_hits,
  coalesce((select n from w where w.week = weeks.week and w.step = 'limit_hit_member_cap'), 0) as member_cap_hits,
  coalesce((select n from p where p.week = weeks.week and p.step = 'moment_space_cap_shown'), 0) as space_cap_offer_shown,
  coalesce((select n from c where c.week = weeks.week and c.moment = 'space_cap'), 0) as space_cap_checkout_opened,
  coalesce((select n from p where p.week = weeks.week and p.step = 'moment_limit_shown'), 0) as space_full_offer_shown,
  coalesce((select n from p where p.week = weeks.week and p.step = 'moment_limit_started'), 0) as space_full_trial_started,
  coalesce((select n from c where c.week = weeks.week and c.moment = 'limit'), 0) as space_full_checkout_opened
from weeks order by weeks.week desc;
revoke all on private.limit_hits_weekly from public, anon, authenticated;
