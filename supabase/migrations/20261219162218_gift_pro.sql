-- WCW-165 / WCW-D100 (T-071, sales E5): Gift Pro.
--
-- Someone pays once for a gift: a founding year of Pro or founding lifetime
-- Pro. Stripe Checkout (payment mode) takes the money; the verified webhook
-- re-reads the Checkout Session from Stripe and stores the gift here with a
-- random code. The buyer sends the code (or a link carrying it). The person
-- who gets it redeems it on one shared space they own or run: Pro for 365 days
-- (year) or with no end date (lifetime). A full refund ends the gift at once,
-- redeemed or not. A lifetime gift takes one of the 300 founding lifetime
-- places like a lifetime pass, from the moment it is paid.
--
-- Additive only: one new table and new functions; the four redefined functions
-- keep every key and rule and only add the gift branch.

-- ---------------------------------------------------------------- gifts
create table if not exists private.pro_gifts (
  stripe_checkout_session_id text primary key check (stripe_checkout_session_id like 'cs\_%'),
  stripe_payment_intent_id text not null unique check (stripe_payment_intent_id like 'pi\_%'),
  buyer_id uuid references auth.users (id) on delete set null,
  stripe_customer_id text not null,
  kind text not null check (kind in ('year', 'lifetime')),
  price_lookup_key text not null check (price_lookup_key in (
    'wcw_gift_year_eur', 'wcw_gift_year_czk', 'wcw_gift_year_usd',
    'wcw_pro_lifetime_eur', 'wcw_pro_lifetime_czk', 'wcw_pro_lifetime_usd',
    'wcw_pro_lifetime_early_eur', 'wcw_pro_lifetime_early_czk', 'wcw_pro_lifetime_early_usd')),
  currency char(3) not null check (currency in ('EUR', 'CZK', 'USD')),
  amount_minor bigint not null check (amount_minor > 0),
  paid_at timestamptz not null,
  -- 12 characters from a 32-letter alphabet without 0/O/1/I: 60 random bits.
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{12}$'),
  -- set null (not cascade) so the gift's history survives a deleted space or account
  space_id uuid references public.spaces (id) on delete set null,
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  pro_until timestamptz, -- year gift: redeemed_at + 365 days; lifetime: null
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now()
);
create index if not exists pro_gifts_space_idx on private.pro_gifts (space_id);
create index if not exists pro_gifts_buyer_idx on private.pro_gifts (buyer_id);
create index if not exists pro_gifts_redeemed_by_idx on private.pro_gifts (redeemed_by);
alter table private.pro_gifts enable row level security;
revoke all on private.pro_gifts from public, anon, authenticated;

-- Failed redeem tries per person, so a code can't be guessed by trying many.
create table if not exists private.gift_redeem_misses (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists gift_redeem_misses_user_idx on private.gift_redeem_misses (user_id, at);
alter table private.gift_redeem_misses enable row level security;
revoke all on private.gift_redeem_misses from public, anon, authenticated;

-- The active gift on a space, if any (lifetime first, then the latest end).
create or replace function private.space_active_gift(p_space uuid) returns private.pro_gifts
language sql stable security definer set search_path = '' as $$
  select g.* from private.pro_gifts g
   where g.space_id = p_space and g.revoked_at is null and g.redeemed_at is not null
     and (g.pro_until is null or g.pro_until > now())
   order by g.pro_until desc nulls first
   limit 1;
$$;
revoke execute on function private.space_active_gift(uuid) from public, anon, authenticated;

create or replace function private.space_has_gift(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.space_active_gift(p_space)).stripe_checkout_session_id is not null;
$$;
revoke execute on function private.space_has_gift(uuid) from public, anon, authenticated;

-- Latest definition: 20261216071000_price_ladder_lifetime.sql. Change: gift branch.
create or replace function private.space_is_pro(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.space_subscriptions s
    where s.space_id = p_space and private.subscription_entitles(s)
  ) or private.space_has_lifetime(p_space) or private.space_is_comp(p_space) or private.space_has_gift(p_space);
$$;
revoke execute on function private.space_is_pro(uuid) from public, anon;

-- ---------------------------------------------------------------- founding places
-- Latest definition: 20261216150000_usd_lifetime_early_bird.sql. Change: a paid,
-- not refunded lifetime gift takes a lifetime place (redeemed or not).
create or replace function public.billing_founding_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with sold as (
    select
      (select count(distinct s.space_id) from private.space_subscriptions s
        where s.price_lookup_key in ('wcw_pro_annual_eur', 'wcw_pro_annual_czk', 'wcw_pro_annual_usd')
          and s.status not in ('incomplete', 'incomplete_expired')) as annual,
      (select count(*) from private.space_lifetime_passes l where l.revoked_at is null)
        + (select count(*) from private.pro_gifts g where g.kind = 'lifetime' and g.revoked_at is null) as lifetime
  ), open as (select now() < timestamptz '2027-04-01 00:00:00+00' as by_date)
  select jsonb_build_object(
    'ends', '2027-03-31',
    'annual_sold', sold.annual,
    'annual_cap', 1000,
    'annual_open', open.by_date and sold.annual < 1000,
    'lifetime_sold', sold.lifetime,
    'lifetime_cap', 300,
    'lifetime_early_cap', 100,
    'lifetime_open', open.by_date and sold.lifetime < 300
  ) from sold, open;
$$;
revoke execute on function public.billing_founding_status() from public;
grant execute on function public.billing_founding_status() to anon, authenticated, service_role;

-- ---------------------------------------------------------------- status line
-- Latest definition: 20261219160000_pro_status_line.sql. Change: 'gift' line
-- (after lifetime and subscription, before comp and trial); 'lifetime' is also
-- true for a lifetime gift, so the Pro page offers nothing more.
create or replace function public.space_billing_status(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s private.space_subscriptions;
  l private.space_lifetime_passes;
  t private.space_trials;
  g private.pro_gifts;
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
  g := private.space_active_gift(p_space);

  -- Strongest first: a lifetime pass outlives any subscription.
  if l.space_id is not null then
    payer := l.sponsor_id;
    line := jsonb_build_object('kind', 'lifetime', 'ends_at', null, 'renews', false);
  elsif s.space_id is not null and private.subscription_entitles(s) then
    payer := s.sponsor_id;
    line := jsonb_build_object('kind', 'subscription', 'ends_at', s.current_period_end,
      'renews', s.status in ('active', 'trialing', 'past_due') and not s.cancel_at_period_end);
  elsif g.stripe_checkout_session_id is not null then
    -- The giver may not be in the space; the line names nobody.
    line := jsonb_build_object('kind', 'gift', 'ends_at', g.pro_until, 'renews', false);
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
    'lifetime', private.space_has_lifetime(p_space)
      or (g.stripe_checkout_session_id is not null and g.kind = 'lifetime'),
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

-- ---------------------------------------------------------------- checkout
-- Latest definition: 20261216071000_price_ladder_lifetime.sql. Change: a space
-- with an active gift already has Pro (no paying twice).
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
     or private.space_has_lifetime(p_space) or private.space_has_gift(p_space) then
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

-- ---------------------------------------------------------------- buyer (signed in)
-- Anyone signed in may buy a gift; nothing about a space is needed.
create or replace function public.gift_checkout_eligibility()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return jsonb_build_object('user_id', uid);
end $$;
revoke execute on function public.gift_checkout_eligibility() from public, anon;
grant execute on function public.gift_checkout_eligibility() to authenticated;

-- The buyer's own gifts: code, kind and whether it was used. Not where it went.
create or replace function public.my_gifts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'code', g.code,
      'kind', g.kind,
      'currency', g.currency,
      'amount_minor', g.amount_minor,
      'paid_at', g.paid_at,
      'redeemed', g.redeemed_at is not null,
      'redeemed_at', g.redeemed_at,
      'refunded', g.revoked_at is not null
    ) order by g.paid_at desc, g.created_at desc)
    from private.pro_gifts g where g.buyer_id = uid), '[]'::jsonb);
end $$;
revoke execute on function public.my_gifts() from public, anon;
grant execute on function public.my_gifts() to authenticated;

-- ---------------------------------------------------------------- redeem (signed in)
-- Puts a gift on one shared space the caller owns or runs. Codes are read
-- without spaces, dashes or case. An unknown or refunded code answers
-- {ok:false, error:'bad_code'} (same for both, so nobody learns which codes
-- exist) and counts as a miss; 10 misses in an hour stop further tries.
create or replace function public.redeem_gift(p_code text, p_space uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  sp public.spaces;
  r public.member_role;
  g private.pro_gifts;
  v_until timestamptz;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if (select count(*) from private.gift_redeem_misses m where m.user_id = uid and m.at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many tries. Try again in an hour.' using errcode = 'P0001';
  end if;
  select m.role into r from public.space_members m where m.space_id = p_space and m.user_id = uid;
  if r is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if r not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin of this space can add a gift' using errcode = '42501';
  end if;
  select * into sp from public.spaces where id = p_space;
  if sp.kind = 'personal' then raise exception 'Gifts are for shared spaces; your personal space stays free' using errcode = 'P0001'; end if;
  if sp.archived_at is not null then raise exception 'This space is archived' using errcode = 'P0001'; end if;

  select * into g from private.pro_gifts x where x.code = v_code for update;
  if not found or g.revoked_at is not null then
    -- Returned, not raised: a raise would roll back the miss we count.
    insert into private.gift_redeem_misses (user_id) values (uid);
    return jsonb_build_object('ok', false, 'error', 'bad_code');
  end if;
  if g.redeemed_at is not null then
    raise exception 'This gift was already used' using errcode = 'P0001';
  end if;
  if private.space_is_pro(p_space) then
    raise exception 'This space already has Pro. Pick another space, or use the gift when Pro ends.' using errcode = 'P0001';
  end if;

  v_until := case when g.kind = 'year' then now() + interval '365 days' end;
  update private.pro_gifts
     set space_id = p_space, redeemed_by = uid, redeemed_at = now(), pro_until = v_until
   where stripe_checkout_session_id = g.stripe_checkout_session_id;
  return jsonb_build_object('ok', true, 'kind', g.kind, 'space_id', p_space, 'pro_until', v_until);
end $$;
revoke execute on function public.redeem_gift(text, uuid) from public, anon;
grant execute on function public.redeem_gift(text, uuid) to authenticated;

-- ---------------------------------------------------------------- service_role only
-- Store a paid gift Checkout Session read from the Stripe API. Idempotent: the
-- same session again returns 'duplicate'. Returns 'applied', 'duplicate' or
-- 'rejected:<reason>'.
create or replace function public.billing_apply_gift(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_buyer uuid := nullif(p ->> 'buyer_id', '')::uuid;
  v_customer text := p ->> 'customer_id';
  v_code text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea;
  i int;
begin
  if exists (select 1 from private.pro_gifts where stripe_checkout_session_id = p ->> 'session_id') then
    return 'duplicate';
  end if;
  if v_buyer is null then return 'rejected:missing_metadata'; end if;
  if not exists (select 1 from private.billing_customers c where c.user_id = v_buyer and c.stripe_customer_id = v_customer) then
    return 'rejected:customer_mismatch';
  end if;
  loop
    b := extensions.gen_random_bytes(12);
    v_code := '';
    for i in 0..11 loop
      v_code := v_code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); -- 256 % 32 = 0: uniform
    end loop;
    exit when not exists (select 1 from private.pro_gifts where code = v_code);
  end loop;
  insert into private.pro_gifts (
    stripe_checkout_session_id, stripe_payment_intent_id, buyer_id, stripe_customer_id,
    kind, price_lookup_key, currency, amount_minor, paid_at, code)
  values (
    p ->> 'session_id', p ->> 'payment_intent_id', v_buyer, v_customer,
    p ->> 'kind', p ->> 'price_lookup_key', upper(p ->> 'currency'), (p ->> 'amount_minor')::bigint,
    (p ->> 'paid_at')::timestamptz, v_code)
  on conflict (stripe_checkout_session_id) do nothing;
  return 'applied';
end $$;

-- Full refund of a gift payment: the gift stops working, and Pro from it ends
-- now if it was redeemed. Returns the session id, or null when the payment was
-- not a gift.
create or replace function public.billing_revoke_gift_for_refund(p_payment_intent text, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  update private.pro_gifts
     set revoked_at = coalesce(revoked_at, now()), revoke_reason = coalesce(revoke_reason, p_reason)
   where stripe_payment_intent_id = p_payment_intent
  returning stripe_checkout_session_id into v;
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.billing_apply_gift(jsonb)',
    'public.billing_revoke_gift_for_refund(text, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
