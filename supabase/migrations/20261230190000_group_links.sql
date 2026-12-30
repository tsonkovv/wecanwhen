-- Groups on a free-time link (WCW-263, Plamen's research report of 30 Dec 2026: "links that get 3 or more responses" and
-- "responders who create their own link"). Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never
-- people. Expand-only: rows, steps and views there are stay.
--
-- 1. Three more steps of the daily counter:
--      three_in   somebody's times made it three people in one link (whoever asked and two answers)
--      four_in    the same for four (three answers)
--      own_link   a link made on a phone that has answered somebody else's, while that one still runs
-- 2. private.group_links_weekly (SQL editor only): per ISO week how far groups get.
--    Upper bounds: two people of one group can each put the same answers together.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search', 'install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser', 'drop_created', 'drop_confirmed', 'partner_answered', 'low_battery_proposed', 'low_battery_accepted', 'score_tick', 'week_picture_shared', 'three_in', 'four_in', 'own_link'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search', 'install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser', 'drop_created', 'drop_confirmed', 'partner_answered', 'low_battery_proposed', 'low_battery_accepted', 'score_tick', 'week_picture_shared', 'three_in', 'four_in', 'own_link') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

create or replace view private.group_links_weekly with (security_invoker = true) as
with w as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step = 'link_made') as made,
    sum(n) filter (where step = 'answered') as answered,
    sum(n) filter (where step = 'three_in') as three_in,
    sum(n) filter (where step = 'four_in') as four_in,
    sum(n) filter (where step = 'own_link') as own_link
  from public.together_counts
  where step in ('answered', 'link_made', 'three_in', 'four_in', 'own_link')
  group by 1
)
select week, coalesce(made, 0) as links_made, coalesce(answered, 0) as answered,
  coalesce(three_in, 0) as three_in, coalesce(four_in, 0) as four_in, coalesce(own_link, 0) as own_link,
  round(coalesce(four_in, 0)::numeric / nullif(made, 0), 4) as three_answers_per_link,
  round(coalesce(own_link, 0)::numeric / nullif(answered, 0), 4) as own_links_per_answer
from w order by week desc;
revoke all on private.group_links_weekly from public, anon, authenticated;
