-- Wave 1 counts (WCW-259, Plamen's order of 30 Dec 2026). Same rules as 20261214070000_together_counter.sql (WCW-D49):
-- numbers, never people, and never a word of what somebody typed. Expand-only: rows, steps and views there are stay.
--
-- 1. Seven more steps of the daily counter:
--      drop_created          a line typed into the one field was read and shown as a card (once per opening)
--      drop_confirmed        the card was added
--      partner_answered      somebody answered a question another person asked
--      low_battery_proposed  a lighter day was shown         (slice 2)
--      low_battery_accepted  it was taken                    (slice 2)
--      score_tick            something ticked off on Today   (slice 3)
--      week_picture_shared   the week's picture was sent     (slice 4)
-- 2. private.wave1_weekly (SQL editor only): per ISO week the counts, confirmed per created (guardrail) and answered per
--    confirmed (north star; an upper bound for groups, where one thing can get several answers).
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search', 'install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser', 'drop_created', 'drop_confirmed', 'partner_answered', 'low_battery_proposed', 'low_battery_accepted', 'score_tick', 'week_picture_shared'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search', 'install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser', 'drop_created', 'drop_confirmed', 'partner_answered', 'low_battery_proposed', 'low_battery_accepted', 'score_tick', 'week_picture_shared') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

create or replace view private.wave1_weekly with (security_invoker = true) as
with w as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step = 'drop_created') as created,
    sum(n) filter (where step = 'drop_confirmed') as confirmed,
    sum(n) filter (where step = 'partner_answered') as answered,
    sum(n) filter (where step = 'low_battery_proposed') as low_proposed,
    sum(n) filter (where step = 'low_battery_accepted') as low_accepted,
    sum(n) filter (where step = 'score_tick') as ticks,
    sum(n) filter (where step = 'week_picture_shared') as pictures
  from public.together_counts
  where step in ('drop_created', 'drop_confirmed', 'partner_answered', 'low_battery_proposed', 'low_battery_accepted', 'score_tick', 'week_picture_shared')
  group by 1
)
select week, coalesce(created, 0) as drop_created, coalesce(confirmed, 0) as drop_confirmed, coalesce(answered, 0) as partner_answered,
  round(coalesce(confirmed, 0)::numeric / nullif(created, 0), 4) as confirmed_per_created,
  round(coalesce(answered, 0)::numeric / nullif(confirmed, 0), 4) as answered_per_confirmed,
  coalesce(low_proposed, 0) as low_battery_proposed, coalesce(low_accepted, 0) as low_battery_accepted,
  coalesce(ticks, 0) as score_tick, coalesce(pictures, 0) as week_picture_shared
from w order by week desc;
revoke all on private.wave1_weekly from public, anon, authenticated;
