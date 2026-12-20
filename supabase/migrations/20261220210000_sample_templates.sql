-- WCW-204 / WCW-D122 (Muse queue item 13): example overlap, rota templates and ideas search on Free Together.
-- Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never people. Expand-only:
-- existing rows, steps and views are unchanged.
--
-- 1. Four more aggregate counter steps (sent only while FUNNEL_COUNT_ON, at most once per page load):
--      sample_view     the example overlap was shown on /t
--      sample_convert  "Make my own link" tapped on it
--      template_use    a week filled from a rota template (2-2-3, 12 h nights, ...)
--      idea_search     an idea picked from what matched the typed text
--    Nothing about the rota, the start day, the typed text or the picked idea is sent.
-- 2. private.sample_templates_weekly (SQL editor only): per ISO week, the four counts next to links
--    made, sample->own link rate and template use per link made. Kill rule (Muse item 13): idea
--    search under 5% of links made after a fair sample -> keep templates, drop search expansion.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search'));;

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

create or replace view private.sample_templates_weekly with (security_invoker = true) as
with w as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step = 'link_made') as links_made,
    sum(n) filter (where step = 'sample_view') as sample_views,
    sum(n) filter (where step = 'sample_convert') as sample_converts,
    sum(n) filter (where step = 'template_use') as template_uses,
    sum(n) filter (where step = 'idea_search') as idea_searches
  from public.together_counts
  where step in ('sample_view', 'sample_convert', 'template_use', 'idea_search', 'link_made')
  group by 1
)
select week, coalesce(links_made, 0) as links_made, coalesce(sample_views, 0) as sample_views,
  coalesce(sample_converts, 0) as sample_converts,
  round(coalesce(sample_converts, 0)::numeric / nullif(sample_views, 0), 4) as sample_to_own,
  coalesce(template_uses, 0) as template_uses,
  round(coalesce(template_uses, 0)::numeric / nullif(links_made, 0), 4) as template_per_link,
  coalesce(idea_searches, 0) as idea_searches,
  round(coalesce(idea_searches, 0)::numeric / nullif(links_made, 0), 4) as search_per_link
from w order by week desc;
revoke all on private.sample_templates_weekly from public, anon, authenticated;
