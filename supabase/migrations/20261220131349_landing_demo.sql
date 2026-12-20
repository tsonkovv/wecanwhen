-- WCW-195 / WCW-D116 (T-085, Muse queue item 8, P0-3): homepage demo A/B, aggregate only.
-- Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never people. Additive:
-- existing rows, steps and views are unchanged.
--
-- 1. Eight more counter steps (sent only while FUNNEL_COUNT_ON, src/lib/domain/landingDemo.ts):
--      demo_seen / control_seen      a landing load put in the demo / control arm
--      demo_start                    first tap on the example week
--      demo_complete                 the overlap was revealed
--      cta_demo / cta_control        a tap on a landing link to /t, per arm
--      link_made_demo / _control     a Free Together link made by a visitor that arm sent to /t
--    The arm lives in the page's memory (or ?ab= on the /t link): no cookie, no storage, no id.
-- 2. private.landing_demo_ab (SQL editor only): per ISO week and arm, visits, CTA taps, links
--    made and visitor→link rate; demo starts and completions for the demo arm. Kill rule
--    (Muse P0-3): demo arm visitor→link below control after >=500 visits per arm → revert.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

create or replace view private.landing_demo_ab with (security_invoker = true) as
with w as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step = 'demo_seen') as demo_visits,
    sum(n) filter (where step = 'control_seen') as control_visits,
    sum(n) filter (where step = 'cta_demo') as demo_cta,
    sum(n) filter (where step = 'cta_control') as control_cta,
    sum(n) filter (where step = 'link_made_demo') as demo_links,
    sum(n) filter (where step = 'link_made_control') as control_links,
    sum(n) filter (where step = 'demo_start') as demo_starts,
    sum(n) filter (where step = 'demo_complete') as demo_completes
  from public.together_counts
  where step in ('demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control')
  group by 1
)
select week, 'demo'::text as arm, coalesce(demo_visits, 0) as visits, coalesce(demo_cta, 0) as cta_taps,
  coalesce(demo_links, 0) as links_made,
  round(coalesce(demo_links, 0)::numeric / nullif(demo_visits, 0), 4) as visit_to_link,
  coalesce(demo_starts, 0) as demo_starts, coalesce(demo_completes, 0) as demo_completes,
  round(coalesce(demo_completes, 0)::numeric / nullif(demo_visits, 0), 4) as demo_completion
from w
union all
select week, 'control', coalesce(control_visits, 0), coalesce(control_cta, 0), coalesce(control_links, 0),
  round(coalesce(control_links, 0)::numeric / nullif(control_visits, 0), 4), null, null, null
from w;
revoke all on private.landing_demo_ab from public, anon, authenticated;
