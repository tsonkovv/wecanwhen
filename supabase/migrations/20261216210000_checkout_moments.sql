-- WCW-142 (paywall plan, Emilov's part; issue #273): count opened checkouts per
-- moment that brought the person to the Pro page (`/app/pro?from=<moment>`).
-- Expand-only: a sibling of public.pro_counts with the same day/variant split,
-- so the existing counter and its views stay untouched. Aggregate numbers only:
-- no user, space or time of day is stored. Unreadable from the API.

create table public.pro_checkout_moments (
  day date not null default (now() at time zone 'utc')::date,
  variant text not null check (variant in ('paywall', 'trial')),
  moment text not null check (moment in ('direct', 'exit', 'welcome', 'joined', 'open', 'trial_day5', 'trial_ended', 'chip', 'locked')),
  n bigint not null default 0 check (n >= 0),
  primary key (day, variant, moment)
);
alter table public.pro_checkout_moments enable row level security;
revoke all on public.pro_checkout_moments from public, anon, authenticated;

-- A member of the space adds 1 when they open checkout for it. The variant is the
-- space's experiment group (trial for every space since WCW-065 when unassigned).
-- Not gated by the experiment switch: checkout itself is the gate.
create or replace function public.count_checkout_opened(p_space uuid, p_moment text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_space is null or not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_moment is null or p_moment not in ('direct', 'exit', 'welcome', 'joined', 'open', 'trial_day5', 'trial_ended', 'chip', 'locked') then
    raise exception 'unknown moment' using errcode = '22023';
  end if;
  select variant into v from private.space_pro_variant where space_id = p_space;
  insert into public.pro_checkout_moments as c (day, variant, moment, n)
  values ((now() at time zone 'utc')::date, coalesce(v, 'trial'), p_moment, 1)
  on conflict (day, variant, moment) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_checkout_opened(uuid, text) from public, anon;
grant execute on function public.count_checkout_opened(uuid, text) to authenticated;

-- Founder report (SQL editor only): opened checkouts per day and moment.
create or replace view private.checkout_by_moment with (security_invoker = true) as
select day, moment, sum(n) as checkout_opened
from public.pro_checkout_moments
group by day, moment;
revoke all on private.checkout_by_moment from public, anon, authenticated;
