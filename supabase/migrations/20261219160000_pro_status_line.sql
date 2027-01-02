-- WCW-163 / WCW-D99 (issue 315): a Pro status line every member can read.
-- Adds 'line' to space_billing_status: what kind of Pro the space has, who pays
-- (their name in this space), and when it renews or ends. The price, currency and
-- billing details stay visible to the payer only, as before. Additive: every
-- existing key keeps its meaning.

-- Latest definition: 20261216071000_price_ladder_lifetime.sql. Change: 'line'.
create or replace function public.space_billing_status(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s private.space_subscriptions;
  l private.space_lifetime_passes;
  t private.space_trials;
  pro boolean;
  line jsonb;
  payer uuid;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  pro := private.space_is_pro(p_space);
  select * into s from private.space_subscriptions x
   where x.space_id = p_space and x.status not in ('canceled', 'incomplete_expired', 'incomplete')
   order by x.stripe_created_at desc limit 1;
  select * into l from private.space_lifetime_passes x
   where x.space_id = p_space and x.revoked_at is null
   order by x.paid_at desc limit 1;
  select * into t from private.space_trials x where x.space_id = p_space and now() < x.ends_at;

  -- Strongest first: a lifetime pass outlives any subscription.
  if l.space_id is not null then
    payer := l.sponsor_id;
    line := jsonb_build_object('kind', 'lifetime', 'ends_at', null, 'renews', false);
  elsif s.space_id is not null and private.subscription_entitles(s) then
    payer := s.sponsor_id;
    line := jsonb_build_object('kind', 'subscription', 'ends_at', s.current_period_end,
      'renews', s.status in ('active', 'trialing', 'past_due') and not s.cancel_at_period_end);
  elsif private.space_is_comp(p_space) then
    line := jsonb_build_object('kind', 'comp', 'ends_at', null, 'renews', false);
  elsif t.space_id is not null then
    line := jsonb_build_object('kind', 'trial', 'ends_at', t.ends_at, 'renews', false);
  end if;

  if line is not null then
    line := line || jsonb_build_object(
      'payer', (select m.display_name from public.space_members m
                 where m.space_id = p_space and m.user_id = payer limit 1),
      'you_pay', payer is not null and payer = uid);
  end if;

  return jsonb_build_object(
    'space_id', p_space,
    'pro', pro,
    'lifetime', private.space_has_lifetime(p_space),
    'member_cap', private.member_cap(p_space),
    'seats_used', private.seats_used(p_space),
    'is_sponsor', s.sponsor_id is not null and s.sponsor_id = uid,
    'line', line,
    'subscription', case when s.sponsor_id = uid then jsonb_build_object(
      'status', s.status,
      'interval', s.billing_interval,
      'currency', s.currency,
      'unit_amount_minor', s.unit_amount_minor,
      'cancel_at_period_end', s.cancel_at_period_end,
      'current_period_end', s.current_period_end,
      'past_due_since', s.past_due_since,
      'revoked', s.revoked_at is not null
    ) end
  );
end $$;
revoke execute on function public.space_billing_status(uuid) from public, anon;
grant execute on function public.space_billing_status(uuid) to authenticated;
