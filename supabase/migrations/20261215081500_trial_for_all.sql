-- WCW-065 / WCW-D73 (founder, 2026-12-15): at launch every shared space can
-- start the free, no-card 7-day Pro trial. Checkout is not live yet, so the
-- paywall arm of WCW-060 had nothing to sell.
--
-- 1. private.space_entitled(): one server answer to "does this space have Pro
--    right now?" = paid (private.space_is_pro) OR a running trial. space_is_pro
--    keeps meaning "paid" so billing and the experiment report stay correct.
-- 2. Seat cap, the "space is full" sentence and Pro notification choices use it.
--    Which spaces count toward the 2 owned Free spaces still uses paid Pro only,
--    so a trial ending never leaves someone with more Free spaces than allowed.
--    When a trial ends, people already in the space stay (as for any space over
--    its limit); only new adds stop.
-- 3. The experiment switch goes on with 100 % trial. Back to the A/B split
--    later: update private.pro_experiment set trial_share_pct = 50.
-- Additive: functions are replaced in place, no rows are removed.

create or replace function private.space_entitled(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.space_is_pro(p_space) or private.space_trial_active(p_space);
$$;
revoke execute on function private.space_entitled(uuid) from public, anon, authenticated;

-- Latest definition: 20261215042000_free_group_limits.sql. Change: trial counts.
create or replace function private.member_cap(p_space uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when private.space_entitled(p_space) then private.pro_cap()
    when private.owner_has_other_large_free(s.owner_id, s.id) then private.free_cap_small()
    else private.free_cap_large()
  end
  from public.spaces s where s.id = p_space;
$$;
revoke execute on function private.member_cap(uuid) from public, anon;

-- Latest definition: 20261215042000_free_group_limits.sql. Change: trial counts.
create or replace function private.space_full_message(p_space uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.space_entitled(p_space)
      then format('This space is full: Pro spaces hold up to %s people.', private.pro_cap())
    else format('This space is full: it holds up to %s people on Free. Pro makes room for %s.',
                private.member_cap(p_space), private.pro_cap())
  end;
$$;
revoke execute on function private.space_full_message(uuid) from public, anon;

-- Latest definition: 20261215043000_push_notifications.sql. Change: trial counts.
create or replace function private.user_has_pro(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.space_members m
    where m.user_id = p_user and private.space_entitled(m.space_id)
  );
$$;
revoke execute on function private.user_has_pro(uuid) from public, anon, authenticated;

-- Every new assignment is the trial arm; spaces already shown the paywall
-- (none on live at the time of writing) move to the trial arm too.
update private.pro_experiment
   set enabled = true, trial_share_pct = 100, switched_on_at = coalesce(switched_on_at, now())
 where id;
update private.space_pro_variant set variant = 'trial' where variant = 'paywall';
