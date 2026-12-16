-- WCW-140 / WCW-D93: count which Pro moment sold. Adds the Pro-moment steps to
-- the aggregate daily counter (public.pro_counts): one row per day, variant and
-- step, no ids, no per-person events. Same rules as before otherwise.
alter table public.pro_counts drop constraint if exists pro_counts_step_check;
alter table public.pro_counts add constraint pro_counts_step_check check (step in (
  'paywall_shown', 'see_pro_tapped', 'trial_offer_shown', 'trial_started',
  'trial_ending_shown', 'trial_ended_shown', 'checkout_opened',
  'moment_welcome_shown', 'moment_joined_shown', 'moment_open_shown',
  'moment_trial_ending_shown', 'moment_trial_ended_shown',
  'moment_welcome_started', 'moment_joined_started', 'moment_open_started',
  'pro_chip_tapped'));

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
                                         'pro_chip_tapped') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  perform private.bump_pro_count(p_variant, p_step);
end $$;
revoke execute on function public.count_pro_step(text, text) from public, anon;
grant execute on function public.count_pro_step(text, text) to authenticated;

-- Founder view: per day, how often each moment showed and how many trials it started.
create or replace view private.pro_moments with (security_invoker = true) as
select day,
  sum(n) filter (where step = 'moment_welcome_shown')      as welcome_shown,
  sum(n) filter (where step = 'moment_welcome_started')    as welcome_started,
  sum(n) filter (where step = 'moment_joined_shown')       as joined_shown,
  sum(n) filter (where step = 'moment_joined_started')     as joined_started,
  sum(n) filter (where step = 'moment_open_shown')         as open_shown,
  sum(n) filter (where step = 'moment_open_started')       as open_started,
  sum(n) filter (where step = 'moment_trial_ending_shown') as trial_ending_shown,
  sum(n) filter (where step = 'moment_trial_ended_shown')  as trial_ended_shown,
  sum(n) filter (where step = 'pro_chip_tapped')           as chip_tapped,
  sum(n) filter (where step = 'see_pro_tapped')            as see_pro_tapped,
  sum(n) filter (where step = 'trial_started')             as trial_started_all
from public.pro_counts
group by day;
revoke all on private.pro_moments from public, anon, authenticated;
