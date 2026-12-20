-- WCW-199 (Muse queue item 9): weekly streak, kudos and recap share, aggregate only.
-- Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never people. Additive:
-- existing rows, steps and views are unchanged. Nothing about the streak itself leaves the device.
--
-- 1. Six more counter steps (sent only while FUNNEL_COUNT_ON):
--      streak_view       the streak row was on Today (at most once a day per device)
--      streak_frozen     ... while a quiet week was being covered (at most once a day)
--      streak_repaired   a plan kept in the week after a covered week
--      streak_milestone  2, 4, 8 or 12 weeks in a row reached
--      kudos             "Say thanks" sent from the kept-plan card
--      recap_share       the monthly recap picture shared or saved
-- 2. private.streak_weekly (SQL editor only): per ISO week, plans kept, streak views, covered-week
--    views, repairs, repair rate (repaired / frozen views), milestones, thanks, recap shares.
--    Kill rule (Muse item 9): missed-week churn rises vs before, or streak views without kept
--    plans → hide the streak row, keep the recap.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

create or replace view private.streak_weekly with (security_invoker = true) as
select date_trunc('week', day)::date as week,
  coalesce(sum(n) filter (where step = 'plan_kept'), 0) as plans_kept,
  coalesce(sum(n) filter (where step = 'streak_view'), 0) as streak_views,
  coalesce(sum(n) filter (where step = 'streak_frozen'), 0) as covered_views,
  coalesce(sum(n) filter (where step = 'streak_repaired'), 0) as repairs,
  round(coalesce(sum(n) filter (where step = 'streak_repaired'), 0)::numeric / nullif(sum(n) filter (where step = 'streak_frozen'), 0), 4) as repair_rate,
  coalesce(sum(n) filter (where step = 'streak_milestone'), 0) as milestones,
  coalesce(sum(n) filter (where step = 'kudos'), 0) as thanks_sent,
  coalesce(sum(n) filter (where step = 'recap_share'), 0) as recap_shares,
  coalesce(sum(n) filter (where step = 'sunday_planned'), 0) as sunday_planned
from public.together_counts
where step in ('plan_kept', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'sunday_planned')
group by 1;
revoke all on private.streak_weekly from public, anon, authenticated;
