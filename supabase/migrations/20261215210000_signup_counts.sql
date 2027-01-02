-- WCW-105 / WCW-D84 (brain T-030): the sign-up funnel joins the same cookieless
-- counter (rules of 20261214070000_together_counter.sql, WCW-D49): a day, a step
-- name and a number, nothing about anyone. Additive: existing steps, rows and
-- views are kept as they are.
--   signup_cta        "Create your free account" tapped on the landing
--   signup_code_sent  a sign-up code was emailed
--   signup_done       the code was accepted and the account exists
--   signup_space      the new account made its first shared space
-- The app sends these only once SIGNUP_COUNT_ON is true (src/lib/domain/signupSteps.ts).
-- Keep the step list in step with src/lib/domain/togetherSteps.ts.
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples', 'signup_cta', 'signup_code_sent', 'signup_done', 'signup_space') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- The sign-up funnel per day, last 28 days. Founder-only, like together_funnel.
create or replace view private.signup_funnel with (security_invoker = true) as
select day,
  sum(n) filter (where step = 'signup_cta') as tapped,
  sum(n) filter (where step = 'signup_code_sent') as code_sent,
  sum(n) filter (where step = 'signup_done') as accounts,
  sum(n) filter (where step = 'signup_space') as first_space
from public.together_counts
where step like 'signup\_%' and day > (now() at time zone 'utc')::date - 28
group by day;
revoke all on private.signup_funnel from public, anon, authenticated;
