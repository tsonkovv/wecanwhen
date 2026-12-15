-- WCW-079 / WCW-D77 and WCW-080 / WCW-D78: more aggregate steps for the same
-- cookieless counter (rules of 20261214070000_together_counter.sql, WCW-D49):
-- a day, a step name and a number, nothing about anyone. Additive: existing
-- steps, rows and the Free Together funnel view are kept as they are.
--   from_<channel>  a visit arrived from that channel (?s= tag or a search engine)
--   join_<channel>  that same visit went on to finish sign-up
--   page_<name>     a search intent page was opened
-- Channels: tiktok, instagram, facebook, reddit, youtube, search, plan (plan card
-- link), card (Free Together card link). Keep in step with src/lib/domain/togetherSteps.ts.
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made', 'from_tiktok', 'from_instagram', 'from_facebook', 'from_reddit', 'from_youtube', 'from_search', 'from_plan', 'from_card', 'join_tiktok', 'join_instagram', 'join_facebook', 'join_reddit', 'join_youtube', 'join_search', 'join_plan', 'join_card', 'page_groups', 'page_trips', 'page_groceries', 'page_couples') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- One row per channel for the last 28 days: visits, sign-ups in the same visit,
-- and the share of visits that signed up. Founder-only, like together_funnel.
create or replace view private.channel_funnel with (security_invoker = true) as
select substr(step, 6) as channel,
  coalesce(sum(n) filter (where step like 'from\_%'), 0) as visits,
  coalesce(sum(n) filter (where step like 'join\_%'), 0) as signups
from public.together_counts
where (step like 'from\_%' or step like 'join\_%') and day > (now() at time zone 'utc')::date - 28
group by substr(step, 6);
revoke all on private.channel_funnel from public, anon, authenticated;

-- Search intent pages opened per day, last 28 days.
create or replace view private.page_views with (security_invoker = true) as
select day, substr(step, 6) as page, n
from public.together_counts
where step like 'page\_%' and day > (now() at time zone 'utc')::date - 28;
revoke all on private.page_views from public, anon, authenticated;
