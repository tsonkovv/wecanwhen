-- WCW-060 / WCW-D68: paywall (A) vs 7-day free Pro trial (B), OFF by default
-- (founder chose 7 days, 2026-12-15).
--
-- Unit is the shared space (Pro is bought per space, WCW-D22). A space gets a
-- variant the first time an owner or admin opens a Pro screen while the
-- experiment is on; it never changes after that, and every member sees the
-- same one. No cookie, no device ID, nothing in the browser's storage.
--
-- Variant B lets an owner or admin start ONE free trial per space, no card.
-- When it ends the space is simply Free again: nothing is deleted (the trial
-- only ever adds rights). This file does NOT change private.space_is_pro or
-- any billing code (Emilov's area): the shared Pro check reads
-- private.space_trial_active() next to it (handoff T-038 in the brain).
--
-- Funnel taps are an aggregate daily counter (same pattern as together_counts):
-- day, variant, step, number. No user, space or device in it.

-- ---------------------------------------------------------------- settings (one row, founder edits in SQL)
create table private.pro_experiment (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  trial_days int not null default 7 check (trial_days between 1 and 30),
  trial_share_pct int not null default 50 check (trial_share_pct between 0 and 100),
  switched_on_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into private.pro_experiment (id) values (true);
alter table private.pro_experiment enable row level security;
revoke all on private.pro_experiment from public, anon, authenticated;
create trigger pro_experiment_updated_at before update on private.pro_experiment
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------- assignment + trials
create table private.space_pro_variant (
  space_id uuid primary key references public.spaces (id) on delete cascade,
  variant text not null check (variant in ('paywall', 'trial')),
  assigned_at timestamptz not null default now()
);

create table private.space_trials (
  space_id uuid primary key references public.spaces (id) on delete cascade, -- one trial per space, ever
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  check (ends_at > started_at)
);

alter table private.space_pro_variant enable row level security;
alter table private.space_trials enable row level security;
revoke all on private.space_pro_variant, private.space_trials from public, anon, authenticated;

-- True while a granted trial runs. Independent of the switch: turning the
-- experiment off never cuts a running trial short.
create or replace function private.space_trial_active(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.space_trials t where t.space_id = p_space and now() < t.ends_at);
$$;
revoke execute on function private.space_trial_active(uuid) from public, anon;

-- ---------------------------------------------------------------- counter
create table public.pro_counts (
  day date not null default (now() at time zone 'utc')::date,
  variant text not null check (variant in ('paywall', 'trial')),
  step text not null check (step in ('paywall_shown', 'see_pro_tapped', 'trial_offer_shown', 'trial_started',
                                     'trial_ending_shown', 'trial_ended_shown', 'checkout_opened')),
  n bigint not null default 0 check (n >= 0),
  primary key (day, variant, step)
);
alter table public.pro_counts enable row level security;
revoke all on public.pro_counts from public, anon, authenticated;

create or replace function private.bump_pro_count(p_variant text, p_step text) returns void
language sql security definer set search_path = '' as $$
  insert into public.pro_counts as c (day, variant, step, n)
  values ((now() at time zone 'utc')::date, p_variant, p_step, 1)
  on conflict (day, variant, step) do update set n = c.n + 1;
$$;
revoke execute on function private.bump_pro_count(text, text) from public, anon, authenticated;

-- Browsers add 1 to a known step. trial_started is counted by the server only.
create or replace function public.count_pro_step(p_variant text, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not (select enabled from private.pro_experiment) then return; end if;
  if p_variant is null or p_variant not in ('paywall', 'trial')
     or p_step is null or p_step not in ('paywall_shown', 'see_pro_tapped', 'trial_offer_shown',
                                         'trial_ending_shown', 'trial_ended_shown', 'checkout_opened') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  perform private.bump_pro_count(p_variant, p_step);
end $$;
revoke execute on function public.count_pro_step(text, text) from public, anon;
grant execute on function public.count_pro_step(text, text) to authenticated;

-- ---------------------------------------------------------------- client-facing
-- What the app should show for this space. Members only. Assigns a variant on
-- first call by an owner/admin while the experiment is on (shared, non-archived,
-- not already paid Pro). Off: {"enabled": false} plus any trial still running.
create or replace function public.pro_experiment_state(p_space uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cfg private.pro_experiment;
  sp public.spaces;
  v text;
  t private.space_trials;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into cfg from private.pro_experiment;
  select * into sp from public.spaces where id = p_space;
  select variant into v from private.space_pro_variant where space_id = p_space;
  if v is null and cfg.enabled and private.is_admin(p_space) and sp.kind <> 'personal'
     and sp.archived_at is null and not private.space_is_pro(p_space) then
    v := case when random() * 100 < cfg.trial_share_pct then 'trial' else 'paywall' end;
    insert into private.space_pro_variant (space_id, variant) values (p_space, v)
      on conflict (space_id) do nothing;
    select variant into v from private.space_pro_variant where space_id = p_space;
  end if;
  select * into t from private.space_trials where space_id = p_space;
  return jsonb_build_object(
    'space_id', p_space,
    'enabled', cfg.enabled,
    'variant', v,
    'trial_days', cfg.trial_days,
    'paid_pro', private.space_is_pro(p_space),
    'can_start_trial', cfg.enabled and v = 'trial' and t.space_id is null and private.is_admin(p_space)
                       and sp.kind <> 'personal' and sp.archived_at is null and not private.space_is_pro(p_space),
    'trial', case when t.space_id is null then null else jsonb_build_object(
      'started_at', t.started_at, 'ends_at', t.ends_at, 'active', now() < t.ends_at) end
  );
end $$;
revoke execute on function public.pro_experiment_state(uuid) from public, anon;
grant execute on function public.pro_experiment_state(uuid) to authenticated;

-- Owner/admin starts the one free trial for a trial-variant space. No card, no Stripe.
create or replace function public.start_space_trial(p_space uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); cfg private.pro_experiment; sp public.spaces; v text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not private.is_admin(p_space) then
    raise exception 'Only the owner or an admin of this space can start the trial' using errcode = '42501';
  end if;
  select * into cfg from private.pro_experiment;
  if not cfg.enabled then raise exception 'The Pro trial is not available right now' using errcode = 'P0001'; end if;
  select * into sp from public.spaces where id = p_space;
  if sp.kind = 'personal' then raise exception 'Pro is for shared spaces; your personal space stays free' using errcode = 'P0001'; end if;
  if sp.archived_at is not null then raise exception 'This space is archived' using errcode = 'P0001'; end if;
  if private.space_is_pro(p_space) then raise exception 'This space already has Pro' using errcode = 'P0001'; end if;
  select variant into v from private.space_pro_variant where space_id = p_space;
  if v is distinct from 'trial' then raise exception 'The Pro trial is not available for this space' using errcode = 'P0001'; end if;
  if exists (select 1 from private.space_trials where space_id = p_space) then
    raise exception 'This space has already had its free trial' using errcode = 'P0001';
  end if;
  insert into private.space_trials (space_id, started_by, ends_at)
  values (p_space, uid, now() + make_interval(days => cfg.trial_days));
  perform private.bump_pro_count('trial', 'trial_started');
  return public.pro_experiment_state(p_space);
end $$;
revoke execute on function public.start_space_trial(uuid) from public, anon;
grant execute on function public.start_space_trial(uuid) to authenticated;

-- ---------------------------------------------------------------- founder reports (SQL editor only)
create or replace view private.pro_funnel with (security_invoker = true) as
select day, variant,
  sum(n) filter (where step = 'paywall_shown')      as paywall_shown,
  sum(n) filter (where step = 'see_pro_tapped')     as see_pro_tapped,
  sum(n) filter (where step = 'trial_offer_shown')  as trial_offer_shown,
  sum(n) filter (where step = 'trial_started')      as trial_started,
  sum(n) filter (where step = 'trial_ending_shown') as trial_ending_shown,
  sum(n) filter (where step = 'trial_ended_shown')  as trial_ended_shown,
  sum(n) filter (where step = 'checkout_opened')    as checkout_opened
from public.pro_counts
group by day, variant;
revoke all on private.pro_funnel from public, anon, authenticated;

-- Per variant: assigned spaces, trials, paid conversion and revenue per assigned
-- space, plus rolling D7/D30 retention (any member wrote something on or after
-- day 7 / day 30 since assignment, read from updated_at). Counts only.
create or replace view private.pro_experiment_report with (security_invoker = true) as
with last_write as (
  select space_id, max(updated_at) as at from (
    select space_id, updated_at from public.availability
    union all select space_id, updated_at from public.events
    union all select space_id, updated_at from public.tasks
    union all select space_id, updated_at from public.shopping_items
    union all select space_id, updated_at from public.notes
    union all select space_id, updated_at from public.polls
    union all select space_id, updated_at from public.expenses
  ) w group by space_id
), paid as (
  select s.space_id,
    max(case when s.billing_interval = 'year' then s.unit_amount_minor else s.unit_amount_minor * 12 end)
      filter (where s.currency = 'EUR') as eur_minor_per_year,
    max(case when s.billing_interval = 'year' then s.unit_amount_minor else s.unit_amount_minor * 12 end)
      filter (where s.currency = 'CZK') as czk_minor_per_year
  from private.space_subscriptions s
  where private.subscription_entitles(s)
  group by s.space_id
)
select a.variant,
  count(*)                                                              as spaces_assigned,
  count(t.space_id)                                                     as trials_started,
  count(p.space_id)                                                     as paid_now,
  round(100.0 * count(p.space_id) / nullif(count(*), 0), 1)             as paid_pct,
  round(coalesce(sum(p.eur_minor_per_year), 0) / 100.0 / nullif(count(*), 0), 2) as eur_per_assigned_space_year,
  round(coalesce(sum(p.czk_minor_per_year), 0) / 100.0 / nullif(count(*), 0), 2) as czk_per_assigned_space_year,
  count(*) filter (where a.assigned_at < now() - interval '7 days')     as d7_eligible,
  count(*) filter (where a.assigned_at < now() - interval '7 days' and lw.at >= a.assigned_at + interval '7 days') as d7_retained,
  count(*) filter (where a.assigned_at < now() - interval '30 days')    as d30_eligible,
  count(*) filter (where a.assigned_at < now() - interval '30 days' and lw.at >= a.assigned_at + interval '30 days') as d30_retained
from private.space_pro_variant a
left join private.space_trials t on t.space_id = a.space_id
left join paid p on p.space_id = a.space_id
left join last_write lw on lw.space_id = a.space_id
group by a.variant;
revoke all on private.pro_experiment_report from public, anon, authenticated;
