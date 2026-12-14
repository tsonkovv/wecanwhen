-- WCW-033 / WCW-D49: cookieless, aggregate-only counter for the Free Together
-- loop (WCW-032). One row per UTC day and step holds a number, nothing else:
-- no user, session, device, IP, name or week. Browsers can only add 1 to a
-- known step through count_together_step(); nobody can read the table through
-- the API (RLS on, no policies). The founder reads it in the SQL editor.
create table public.together_counts (
  day date not null default (now() at time zone 'utc')::date,
  step text not null check (step in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept')),
  n bigint not null default 0 check (n >= 0),
  primary key (day, step)
);
alter table public.together_counts enable row level security;
revoke all on public.together_counts from public, anon, authenticated;

create or replace function public.count_together_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_step is null or p_step not in ('link_made', 'link_sent', 'link_opened', 'answered', 'result_shared', 'card_saved', 'kept') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  insert into public.together_counts as c (day, step, n)
  values ((now() at time zone 'utc')::date, p_step, 1)
  on conflict (day, step) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_together_step(text) from public;
grant execute on function public.count_together_step(text) to anon, authenticated;

-- Funnel for the last 28 days, for the founder in the SQL editor (not exposed to the API).
create or replace view private.together_funnel with (security_invoker = true) as
select day,
  sum(n) filter (where step = 'link_made')     as link_made,
  sum(n) filter (where step = 'link_sent')     as link_sent,
  sum(n) filter (where step = 'link_opened')   as link_opened,
  sum(n) filter (where step = 'answered')      as answered,
  sum(n) filter (where step = 'result_shared') as result_shared,
  sum(n) filter (where step = 'card_saved')    as card_saved,
  sum(n) filter (where step = 'kept')          as kept
from public.together_counts
where day > (now() at time zone 'utc')::date - 28
group by day;
revoke all on private.together_funnel from public, anon, authenticated;
