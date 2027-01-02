-- P0-1 recipient moment (Plamen 2026-12-20, BIG_PICTURE_FLOWS_PROPOSAL §4): time-to-answer and the
-- result screen, aggregate only (WCW-D49 rules: a day, a step name, a number). Additive: five new
-- counter steps; loop_metrics keeps every column and gains five at the end.
--   answer_under_30s / answer_under_60s / answer_slow   time to answer a link, in buckets (answer_fast = under 10 s)
--   result_planned    the best bet on the result screen was put in a calendar in one tap
--   link_extended     a sender kept a running-out link going another week
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap', 'answer_under_30s', 'answer_under_60s', 'answer_slow', 'result_planned', 'link_extended') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- Loop metrics: same columns as 20261220060000_loop_metrics.sql, five more at the end.
create or replace view private.loop_metrics with (security_invoker = true) as
with days as (
  select generate_series((now() at time zone 'utc')::date - 27, (now() at time zone 'utc')::date, interval '1 day')::date as day
), s as (
  select day,
    sum(n) filter (where step = 'link_opened') as opened,
    sum(n) filter (where step = 'answered') as answered,
    sum(n) filter (where step = 'answer_fast') as answer_fast,
    sum(n) filter (where step = 'answer_chips') as answer_chips,
    sum(n) filter (where step = 'answer_resumed') as answer_resumed,
    sum(n) filter (where step = 'overlap_shown') as overlap_shown,
    sum(n) filter (where step = 'plan_from_overlap') as plan_from_overlap,
    sum(n) filter (where step = 'rota_autofilled') as rota_autofilled,
    sum(n) filter (where step = 'plan_rescued') as plan_rescued,
    sum(n) filter (where step = 'today_open') as today_open,
    sum(n) filter (where step = 'answer_under_30s') as a30,
    sum(n) filter (where step = 'answer_under_60s') as a60,
    sum(n) filter (where step = 'answer_slow') as aslow,
    sum(n) filter (where step = 'result_planned') as result_planned,
    sum(n) filter (where step = 'link_extended') as link_extended
  from public.together_counts group by day
)
select d.day,
  coalesce(s.opened, 0) as links_opened,
  coalesce(s.answered, 0) as answered,
  round(s.answered::numeric / nullif(s.opened, 0), 3) as partner_answer_rate,
  coalesce(s.answer_fast, 0) as answers_under_10s,
  coalesce(s.answer_chips, 0) as answers_chips_only,
  coalesce(s.answer_resumed, 0) as answers_resumed,
  coalesce(s.overlap_shown, 0) as overlap_shown,
  coalesce(s.plan_from_overlap, 0) as plans_from_overlap,
  round(s.plan_from_overlap::numeric / nullif(s.overlap_shown, 0), 3) as overlap_to_plan_rate,
  coalesce(s.rota_autofilled, 0) as rota_autofilled,
  coalesce(s.plan_rescued, 0) as plans_rescued,
  coalesce(s.today_open, 0) as today_opens,
  coalesce(s.a30, 0) as answers_10_to_30s,
  coalesce(s.a60, 0) as answers_30_to_60s,
  coalesce(s.aslow, 0) as answers_over_60s,
  coalesce(s.result_planned, 0) as results_planned,
  coalesce(s.link_extended, 0) as links_extended
from days d left join s on s.day = d.day
order by d.day desc;
revoke all on private.loop_metrics from public, anon, authenticated;
