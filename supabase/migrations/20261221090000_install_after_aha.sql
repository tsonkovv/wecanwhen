-- WCW-205 / WCW-D123 (Muse queue item 14): Home Screen install after the aha.
-- Same rules as 20261214070000_together_counter.sql (WCW-D49): numbers, never people. Expand-only:
-- existing rows, steps and views are unchanged.
--
-- 1. Five more aggregate counter steps (sent only while FUNNEL_COUNT_ON):
--      install_offer_shown  the Home Screen card was shown (Today or the Free Together result), once per page load
--      install_offer_tap    it was opened / Install tapped
--      app_installed        this device installed the app (browser said so, or first open from the Home Screen), once per device
--      w4_back_installed    a device opened the app 21-34 days after its first open, from the Home Screen; once per device
--      w4_back_browser      the same, in a browser tab
--    Nothing about the device, the browser or the person is sent.
-- 2. private.install_weekly (SQL editor only): per ISO week, offers, taps, installs, install per offer,
--    and the two week-4 return counts. Kill rule (Muse item 14): install base tiny or no week-4 lift
--    for installed devices -> keep the PWA, park the widget.
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.

alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search', 'install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended', 'pricing_view', 'plan_free', 'plan_monthly', 'plan_annual', 'plan_lifetime', 'intent_gate', 'intent_signup_done', 'checkout_view', 'intent_checkout_view', 'visit', 'plan_made', 'sunday_shown', 'sunday_planned', 'rota_saved', 'demo_seen', 'control_seen', 'demo_start', 'demo_complete', 'cta_demo', 'cta_control', 'link_made_demo', 'link_made_control', 'streak_view', 'streak_frozen', 'streak_repaired', 'streak_milestone', 'kudos', 'recap_share', 'limit_hit_space_cap', 'limit_hit_member_cap', 'sample_view', 'sample_convert', 'template_use', 'idea_search', 'install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

create or replace view private.install_weekly with (security_invoker = true) as
with w as (
  select date_trunc('week', day)::date as week,
    sum(n) filter (where step = 'install_offer_shown') as offers,
    sum(n) filter (where step = 'install_offer_tap') as taps,
    sum(n) filter (where step = 'app_installed') as installs,
    sum(n) filter (where step = 'w4_back_installed') as w4_installed,
    sum(n) filter (where step = 'w4_back_browser') as w4_browser
  from public.together_counts
  where step in ('install_offer_shown', 'install_offer_tap', 'app_installed', 'w4_back_installed', 'w4_back_browser')
  group by 1
)
select week, coalesce(offers, 0) as offers, coalesce(taps, 0) as taps, coalesce(installs, 0) as installs,
  round(coalesce(installs, 0)::numeric / nullif(offers, 0), 4) as install_per_offer,
  coalesce(w4_installed, 0) as w4_back_installed, coalesce(w4_browser, 0) as w4_back_browser
from w order by week desc;
revoke all on private.install_weekly from public, anon, authenticated;
