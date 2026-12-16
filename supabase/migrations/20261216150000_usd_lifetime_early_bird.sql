-- WCW-132 (T-061, WCW-D89): US dollar prices and the early-bird founding lifetime.
--
-- 1. Subscriptions may use the USD ladder keys (monthly $6.99, yearly list
--    $59.99, founding yearly $39.99) and store currency USD.
-- 2. Lifetime passes may use the early-bird keys (first 100 places at
--    €99 / $99 / 1 990 Kč) and the full USD key ($149), currency USD.
-- 3. billing_founding_status() counts the USD founding yearly as a founding
--    place and also reports the early-bird cap, so the Pro page can show
--    which lifetime price is on sale. Checkout picks the key from this count
--    on the server; the browser never names a price.
--
-- Additive only: no rows change. Checks are replaced by wider ones in the same
-- transaction; every existing value stays allowed.

-- ---------------------------------------------------------------- 1. subscriptions
alter table private.space_subscriptions drop constraint space_subscriptions_price_lookup_key_check;
alter table private.space_subscriptions add constraint space_subscriptions_price_lookup_key_check check (price_lookup_key in (
  'wcw_pro_monthly_eur', 'wcw_pro_annual_eur', 'wcw_pro_monthly_czk', 'wcw_pro_annual_czk',
  'wcw_pro_monthly_v2_eur', 'wcw_pro_annual_v2_eur', 'wcw_pro_monthly_v2_czk', 'wcw_pro_annual_v2_czk',
  'wcw_pro_monthly_v2_usd', 'wcw_pro_annual_v2_usd', 'wcw_pro_annual_usd'));
alter table private.space_subscriptions drop constraint space_subscriptions_currency_check;
alter table private.space_subscriptions add constraint space_subscriptions_currency_check check (currency in ('EUR', 'CZK', 'USD'));

-- ---------------------------------------------------------------- 2. lifetime passes
alter table private.space_lifetime_passes drop constraint space_lifetime_passes_price_lookup_key_check;
alter table private.space_lifetime_passes add constraint space_lifetime_passes_price_lookup_key_check check (price_lookup_key in (
  'wcw_pro_lifetime_eur', 'wcw_pro_lifetime_czk', 'wcw_pro_lifetime_usd',
  'wcw_pro_lifetime_early_eur', 'wcw_pro_lifetime_early_czk', 'wcw_pro_lifetime_early_usd'));
alter table private.space_lifetime_passes drop constraint space_lifetime_passes_currency_check;
alter table private.space_lifetime_passes add constraint space_lifetime_passes_currency_check check (currency in ('EUR', 'CZK', 'USD'));

-- ---------------------------------------------------------------- 3. founding places
-- Latest definition: 20261216071000_price_ladder_lifetime.sql. Change: USD
-- founding yearly key; lifetime_early_cap (mirrors FOUNDING_LIFETIME_EARLY_CAP).
create or replace function public.billing_founding_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with sold as (
    select
      (select count(distinct s.space_id) from private.space_subscriptions s
        where s.price_lookup_key in ('wcw_pro_annual_eur', 'wcw_pro_annual_czk', 'wcw_pro_annual_usd')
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
    'lifetime_early_cap', 100,
    'lifetime_open', open.by_date and sold.lifetime < 300
  ) from sold, open;
$$;
-- Counts only, no names or ids: the Pro page may show "places left" to anyone.
revoke execute on function public.billing_founding_status() from public;
grant execute on function public.billing_founding_status() to anon, authenticated, service_role;
