-- Roadmap 2026-12-20, Batch A (brain task: see PR): the three loop metrics Plamen asked for.
--   partner-answer rate   answered / link_opened (Free Together counter, already counted)
--   overlap → plan        plan_from_overlap / overlap_shown (new counter steps)
--   week-4 retained       shared spaces with any change in days 21–27 after they were made
-- Aggregate only, same rules as 20261214070000_together_counter.sql (WCW-D49): a day, a step
-- name and a number; spaces are counted, never named. Additive: eight new counter steps,
-- existing rows, steps and views unchanged.
--   answer_fast        a Free Together answer sent within 10 s of opening the link (A1)
--   answer_chips       an answer sent with the quick chips only, grid never opened (A1)
--   answer_resumed     an answer in progress was picked up again on the same phone (A1)
--   rota_autofilled    a saved rota filled the weeks ahead by itself (A2)
--   plan_rescued       a plan a shift change killed was moved to the new best bet (A2)
--   today_open         Today opened (once a day per device) (A3)
--   overlap_shown      Today showed a next time together (once a day per device) (A3)
--   plan_from_overlap  a plan was made from a shown overlap (A3)
-- Keep the step list in step with src/lib/domain/togetherSteps.ts (src/lib/domain/togetherSteps.test.ts checks it).
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space', 'first_plan', 'plan_kept', 'link_nudged', 'answer_fast', 'answer_chips', 'answer_resumed', 'rota_autofilled', 'plan_rescued', 'today_open', 'overlap_shown', 'plan_from_overlap') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- Loop metrics per UTC day, last 28 days. Founder-only (SQL editor), like app_funnel.
-- Rates are null on a day with nothing to divide by.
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
    sum(n) filter (where step = 'today_open') as today_open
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
  coalesce(s.today_open, 0) as today_opens
from days d left join s on s.day = d.day
order by d.day desc;
revoke all on private.loop_metrics from public, anon, authenticated;

-- Week-4 retention: shared spaces made in each of the last 12 weeks (ISO week, UTC), and how
-- many had any plan, free/busy, to-do, shopping or poll change in days 21–27 after they were
-- made. A cohort younger than 28 days is still open (retained may still grow).
create or replace view private.space_retention with (security_invoker = true) as
with sp as (
  select id, created_at from public.spaces
  where kind <> 'personal' and created_at >= date_trunc('week', now()) - interval '11 weeks'
), touched as (
  select sp.id from sp where exists (
    select 1 from (
      select space_id, updated_at from public.events
      union all select space_id, updated_at from public.availability
      union all select space_id, updated_at from public.tasks
      union all select space_id, updated_at from public.shopping_items
      union all select space_id, updated_at from public.polls
    ) x
    where x.space_id = sp.id and x.updated_at >= sp.created_at + interval '21 days' and x.updated_at < sp.created_at + interval '28 days'
  )
)
select (date_trunc('week', sp.created_at at time zone 'utc'))::date as cohort_week,
  count(*) as spaces,
  count(*) filter (where sp.id in (select id from touched)) as retained_week4,
  round((count(*) filter (where sp.id in (select id from touched)))::numeric / nullif(count(*), 0), 3) as week4_rate,
  bool_or(sp.created_at > now() - interval '28 days') as still_open
from sp
group by 1
order by 1 desc;
revoke all on private.space_retention from public, anon, authenticated;
