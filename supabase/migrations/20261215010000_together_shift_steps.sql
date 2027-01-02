-- WCW-050 / WCW-D63: two more aggregate steps for the shift-worker landing test.
-- Same rules as 20261214070000_together_counter.sql: a day, a step name and a
-- number, nothing about anyone. Additive: existing steps and rows are kept.
--   shifts_viewed     the /shifts page was opened
--   shifts_link_made  a Free Together link was made after arriving from /shifts
alter table public.together_counts drop constraint together_counts_step_check;
alter table public.together_counts add constraint together_counts_step_check
  check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made'));

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept', 'shifts_viewed', 'shifts_link_made') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- The funnel view gains the two columns at the end (allowed by create or replace).
create or replace view private.together_funnel with (security_invoker = true) as
select day,
  sum(n) filter (where step = 'link_made')        as link_made,
  sum(n) filter (where step = 'link_sent')        as link_sent,
  sum(n) filter (where step = 'link_opened')      as link_opened,
  sum(n) filter (where step = 'answered')         as answered,
  sum(n) filter (where step = 'result_shared')    as result_shared,
  sum(n) filter (where step = 'card_saved')       as card_saved,
  sum(n) filter (where step = 'kept')             as kept,
  sum(n) filter (where step = 'shifts_viewed')    as shifts_viewed,
  sum(n) filter (where step = 'shifts_link_made') as shifts_link_made
from public.together_counts
where day > (now() at time zone 'utc')::date - 28
group by day;
revoke all on private.together_funnel from public, anon, authenticated;
