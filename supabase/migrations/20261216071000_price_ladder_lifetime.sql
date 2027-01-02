-- WCW-121 (T-061, WCW-D86): the price ladder on the server.
--
-- 1. New recurring prices for the ladder (monthly €6.99 / 139 Kč, yearly list
--    €59.99 / 1 190 Kč) get their own Stripe lookup keys (_v2). The existing
--    yearly price (€39.99 / 799 Kč) becomes the founding yearly price; anyone
--    already on it is a founding subscriber (handoff item 4).
-- 2. Founding lifetime (€149 / 2 990 Kč): a one-time Checkout payment that
--    gives one shared space Pro with no end date. Stored in
--    private.space_lifetime_passes, granted only from a verified webhook that
--    re-reads the Checkout Session from Stripe. A full refund ends it at once.
-- 3. Founding offers close on 2027-03-31 (end of day, UTC) or when the places
--    are gone (1,000 founding yearly groups, 300 lifetime groups).
--    public.billing_founding_status() gives the counts; checkout refuses a
--    closed offer. Constants mirror src/lib/domain/priceLadder.ts.
--
-- Additive only: no rows change, nothing is dropped except the lookup-key
-- check, which is replaced by a wider one in the same transaction.

-- ---------------------------------------------------------------- 1. lookup keys
alter table private.space_subscriptions drop constraint space_subscriptions_price_lookup_key_check;
alter table private.space_subscriptions add constraint space_subscriptions_price_lookup_key_check check (price_lookup_key in (
  'wcw_pro_monthly_eur', 'wcw_pro_annual_eur', 'wcw_pro_monthly_czk', 'wcw_pro_annual_czk',
  'wcw_pro_monthly_v2_eur', 'wcw_pro_annual_v2_eur', 'wcw_pro_monthly_v2_czk', 'wcw_pro_annual_v2_czk'));

-- ---------------------------------------------------------------- 2. lifetime passes
create table if not exists private.space_lifetime_passes (
  stripe_checkout_session_id text primary key check (stripe_checkout_session_id like 'cs\_%'),
  stripe_payment_intent_id text not null unique check (stripe_payment_intent_id like 'pi\_%'),
  -- set null (not cascade) so billing history survives; deleting a Pro space is blocked
  space_id uuid references public.spaces (id) on delete set null,
  sponsor_id uuid references auth.users (id) on delete set null,
  stripe_customer_id text not null,
  price_lookup_key text not null check (price_lookup_key in ('wcw_pro_lifetime_eur', 'wcw_pro_lifetime_czk')),
  currency char(3) not null check (currency in ('EUR', 'CZK')),
  amount_minor bigint not null check (amount_minor > 0),
  paid_at timestamptz not null,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now()
);
create index if not exists space_lifetime_passes_space_idx on private.space_lifetime_passes (space_id);
create index if not exists space_lifetime_passes_sponsor_idx on private.space_lifetime_passes (sponsor_id);
alter table private.space_lifetime_passes enable row level security;
revoke all on private.space_lifetime_passes from public, anon, authenticated;

create or replace function private.space_has_lifetime(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.space_lifetime_passes l
    where l.space_id = p_space and l.revoked_at is null
  );
$$;
revoke execute on function private.space_has_lifetime(uuid) from public, anon, authenticated;

-- Latest definition: 20261215123000_comp_access.sql. Change: lifetime branch.
create or replace function private.space_is_pro(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.space_subscriptions s
    where s.space_id = p_space and private.subscription_entitles(s)
  ) or private.space_has_lifetime(p_space) or private.space_is_comp(p_space);
$$;
revoke execute on function private.space_is_pro(uuid) from public, anon;

-- ---------------------------------------------------------------- 3. founding places
-- Founding yearly: spaces that ever started the €39.99 / 799 Kč yearly price.
-- Founding lifetime: passes not refunded.
create or replace function public.billing_founding_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with sold as (
    select
      (select count(distinct s.space_id) from private.space_subscriptions s
        where s.price_lookup_key in ('wcw_pro_annual_eur', 'wcw_pro_annual_czk')
          and s.status not in ('incomplete', 'incomplete_expired')) as annual,
      (select count(*) from private.space_lifetime_passes l where l.revoked_at is null) as lifetime
  ), open as (select now() < timestamptz '2027-04-01 00:00:00+00' as by_date)
  select jsonb_build_object(
    'ends', '2027-03-31',
    'annual_sold', sold.annual,
    'annual_cap', 1000,
    'annual_open', open.by_date and sold.annual < 1000,
    'lifetime_sold', sold.lifetime,
    'lifetime_cap', 300,
    'lifetime_open', open.by_date and sold.lifetime < 300
  ) from sold, open;
$$;
-- Counts only, no names or ids: the Pro page may show "places left" to anyone.
revoke execute on function public.billing_founding_status() from public;
grant execute on function public.billing_founding_status() to anon, authenticated, service_role;

-- ---------------------------------------------------------------- status and eligibility
-- Latest definition: 20261213191000_billing.sql. Change: 'lifetime' for members.
create or replace function public.space_billing_status(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s private.space_subscriptions; pro boolean;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  pro := private.space_is_pro(p_space);
  select * into s from private.space_subscriptions x
   where x.space_id = p_space and x.status not in ('canceled', 'incomplete_expired', 'incomplete')
   order by x.stripe_created_at desc limit 1;
  return jsonb_build_object(
    'space_id', p_space,
    'pro', pro,
    'lifetime', private.space_has_lifetime(p_space),
    'member_cap', private.member_cap(p_space),
    'seats_used', private.seats_used(p_space),
    'is_sponsor', s.sponsor_id is not null and s.sponsor_id = uid,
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

-- Latest definition: 20261213191000_billing.sql. Change: a lifetime pass counts
-- as Pro in this space and as the person's one sponsored space.
create or replace function public.billing_checkout_eligibility(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sp public.spaces; r public.member_role;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select m.role into r from public.space_members m where m.space_id = p_space and m.user_id = uid;
  if r is null then raise exception 'Not allowed' using errcode = '42501'; end if; -- don't reveal the space exists
  if r not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin of this space can upgrade it' using errcode = '42501';
  end if;
  select * into sp from public.spaces where id = p_space;
  if sp.kind = 'personal' then raise exception 'Pro is for shared spaces; your personal space stays free' using errcode = 'P0001'; end if;
  if sp.archived_at is not null then raise exception 'This space is archived' using errcode = 'P0001'; end if;
  if exists (select 1 from private.space_subscriptions s
             where s.space_id = p_space and s.status not in ('canceled', 'incomplete_expired', 'incomplete'))
     or private.space_has_lifetime(p_space) then
    raise exception 'This space already has Pro' using errcode = 'P0001';
  end if;
  -- launch scope: one sponsored Pro space per person (PRODUCT-CONTRACT)
  if exists (select 1 from private.space_subscriptions s
             where s.sponsor_id = uid and s.status not in ('canceled', 'incomplete_expired', 'incomplete'))
     or exists (select 1 from private.space_lifetime_passes l where l.sponsor_id = uid and l.revoked_at is null) then
    raise exception 'You already pay for Pro in another space' using errcode = 'P0001';
  end if;
  return jsonb_build_object('user_id', uid, 'space_id', sp.id, 'space_name', sp.name);
end $$;
revoke execute on function public.billing_checkout_eligibility(uuid) from public, anon;
grant execute on function public.billing_checkout_eligibility(uuid) to authenticated;

-- ---------------------------------------------------------------- service_role only
-- Store a paid lifetime Checkout Session read from the Stripe API. Idempotent:
-- the same session again returns 'duplicate'. Returns 'applied', 'duplicate'
-- or 'rejected:<reason>' (same checks as a first subscription snapshot).
create or replace function public.billing_apply_lifetime(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_space uuid := nullif(p ->> 'space_id', '')::uuid;
  v_sponsor uuid := nullif(p ->> 'sponsor_id', '')::uuid;
  v_customer text := p ->> 'customer_id';
  sp public.spaces;
begin
  if exists (select 1 from private.space_lifetime_passes where stripe_checkout_session_id = p ->> 'session_id') then
    return 'duplicate';
  end if;
  if v_space is null or v_sponsor is null then return 'rejected:missing_metadata'; end if;
  select * into sp from public.spaces where id = v_space;
  if not found then return 'rejected:unknown_space'; end if;
  if sp.kind = 'personal' then return 'rejected:personal_space'; end if;
  if not exists (select 1 from private.billing_customers c where c.user_id = v_sponsor and c.stripe_customer_id = v_customer) then
    return 'rejected:customer_mismatch';
  end if;
  if not exists (select 1 from public.space_members m where m.space_id = v_space and m.user_id = v_sponsor and m.role in ('owner', 'admin')) then
    return 'rejected:sponsor_not_admin';
  end if;
  insert into private.space_lifetime_passes (
    stripe_checkout_session_id, stripe_payment_intent_id, space_id, sponsor_id, stripe_customer_id,
    price_lookup_key, currency, amount_minor, paid_at)
  values (
    p ->> 'session_id', p ->> 'payment_intent_id', v_space, v_sponsor, v_customer,
    p ->> 'price_lookup_key', upper(p ->> 'currency'), (p ->> 'amount_minor')::bigint, (p ->> 'paid_at')::timestamptz)
  on conflict (stripe_checkout_session_id) do nothing;
  return 'applied';
end $$;

-- Full refund of a lifetime payment: Pro off now. Returns the session id, or
-- null when the payment was not a lifetime pass (then it is a subscription).
create or replace function public.billing_revoke_lifetime_for_refund(p_payment_intent text, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  update private.space_lifetime_passes
     set revoked_at = coalesce(revoked_at, now()), revoke_reason = coalesce(revoke_reason, p_reason)
   where stripe_payment_intent_id = p_payment_intent
  returning stripe_checkout_session_id into v;
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.billing_apply_lifetime(jsonb)',
    'public.billing_revoke_lifetime_for_refund(text, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Deleting a space with a lifetime pass is allowed (there is nothing to cancel);
-- the pass row keeps its history with space_id set to null.
