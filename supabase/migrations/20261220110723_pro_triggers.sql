-- WCW-189 / WCW-D111 (Muse queue item 5, T-081): contextual Pro offers after the
-- aha (plan kept, rota set, Sunday minute, Free limit). Adds per-trigger steps
-- to the aggregate daily counter (public.pro_counts): shown (paywall_view),
-- dismissed (dismiss) and started (trial_start) for each trigger, plus
-- "dismissed" for the older moments. Same rules as before: one row per day,
-- variant and step, no ids, no per-person events. Expand-only.
alter table public.pro_counts drop constraint if exists pro_counts_step_check;
alter table public.pro_counts add constraint pro_counts_step_check check (step in (
  'paywall_shown', 'see_pro_tapped', 'trial_offer_shown', 'trial_started',
  'trial_ending_shown', 'trial_ended_shown', 'checkout_opened',
  'moment_welcome_shown', 'moment_joined_shown', 'moment_open_shown',
  'moment_trial_ending_shown', 'moment_trial_ended_shown',
  'moment_welcome_started', 'moment_joined_started', 'moment_open_started',
  'pro_chip_tapped',
  'moment_kept_shown', 'moment_rota_shown', 'moment_sunday_shown', 'moment_limit_shown',
  'moment_kept_started', 'moment_rota_started', 'moment_sunday_started', 'moment_limit_started',
  'moment_welcome_dismissed', 'moment_joined_dismissed', 'moment_open_dismissed',
  'moment_trial_ending_dismissed', 'moment_trial_ended_dismissed',
  'moment_kept_dismissed', 'moment_rota_dismissed', 'moment_sunday_dismissed', 'moment_limit_dismissed'));

create or replace function public.count_pro_step(p_variant text, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not (select enabled from private.pro_experiment) then return; end if;
  if p_variant is null or p_variant not in ('paywall', 'trial')
     or p_step is null or p_step not in ('paywall_shown', 'see_pro_tapped', 'trial_offer_shown',
                                         'trial_ending_shown', 'trial_ended_shown', 'checkout_opened',
                                         'moment_welcome_shown', 'moment_joined_shown', 'moment_open_shown',
                                         'moment_trial_ending_shown', 'moment_trial_ended_shown',
                                         'moment_welcome_started', 'moment_joined_started', 'moment_open_started',
                                         'pro_chip_tapped',
                                         'moment_kept_shown', 'moment_rota_shown', 'moment_sunday_shown', 'moment_limit_shown',
                                         'moment_kept_started', 'moment_rota_started', 'moment_sunday_started', 'moment_limit_started',
                                         'moment_welcome_dismissed', 'moment_joined_dismissed', 'moment_open_dismissed',
                                         'moment_trial_ending_dismissed', 'moment_trial_ended_dismissed',
                                         'moment_kept_dismissed', 'moment_rota_dismissed', 'moment_sunday_dismissed', 'moment_limit_dismissed') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  perform private.bump_pro_count(p_variant, p_step);
end $$;
revoke execute on function public.count_pro_step(text, text) from public, anon;
grant execute on function public.count_pro_step(text, text) to authenticated;

-- Opened checkouts per trigger (the sheet links to /app/pro?from=<trigger>).
alter table public.pro_checkout_moments drop constraint if exists pro_checkout_moments_moment_check;
alter table public.pro_checkout_moments add constraint pro_checkout_moments_moment_check check (moment in (
  'direct', 'exit', 'welcome', 'joined', 'open', 'trial_ending', 'trial_ended', 'chip',
  'kept', 'rota', 'sunday', 'limit'));

create or replace function public.count_checkout_opened(p_space uuid, p_moment text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_space is null or not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_moment is null or p_moment not in ('direct', 'exit', 'welcome', 'joined', 'open', 'trial_ending', 'trial_ended', 'chip',
                                          'kept', 'rota', 'sunday', 'limit') then
    raise exception 'unknown moment' using errcode = '22023';
  end if;
  select variant into v from private.space_pro_variant where space_id = p_space;
  insert into public.pro_checkout_moments as c (day, variant, moment, n)
  values ((now() at time zone 'utc')::date, coalesce(v, 'trial'), p_moment, 1)
  on conflict (day, variant, moment) do update set n = c.n + 1;
end $$;
revoke execute on function public.count_checkout_opened(uuid, text) from public, anon;
grant execute on function public.count_checkout_opened(uuid, text) to authenticated;

-- Founder view (SQL editor only), the queue-item-5 metric per trigger and day:
-- paywall_view → dismiss / trial_start → checkout opened. Kill rule: a trigger
-- under 1% trial starts after 500 views (or complaints rising) goes off in
-- MOMENTS_ON (src/lib/domain/proMoments.ts).
create or replace view private.pro_triggers with (security_invoker = true) as
with t(trigger) as (values ('kept'), ('rota'), ('sunday'), ('limit'), ('welcome'), ('joined'), ('open'), ('trial_ending'), ('trial_ended')),
steps as (
  select day, step, n from public.pro_counts where step like 'moment\_%'
)
select c.day, t.trigger,
  sum(c.n) filter (where c.step = 'moment_' || t.trigger || '_shown')     as paywall_view,
  sum(c.n) filter (where c.step = 'moment_' || t.trigger || '_dismissed') as dismiss,
  sum(c.n) filter (where c.step = 'moment_' || t.trigger || '_started')   as trial_start,
  (select sum(m.n) from public.pro_checkout_moments m where m.day = c.day and m.moment = t.trigger) as checkout_opened
from t join steps c on c.step in ('moment_' || t.trigger || '_shown', 'moment_' || t.trigger || '_dismissed', 'moment_' || t.trigger || '_started')
group by c.day, t.trigger;
revoke all on private.pro_triggers from public, anon, authenticated;
