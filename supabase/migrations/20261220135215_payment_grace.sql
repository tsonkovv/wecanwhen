-- WCW-196 / WCW-D117 (D112 D5, Emilov's part of the dunning plan): Pro stays on
-- after a failed renewal for as long as Stripe keeps retrying the card. Stripe's
-- default Smart Retries window is "up to 8 tries within 2 weeks", so grace goes
-- from 7 to 14 days. Before this a card that went through on day 10 had already
-- switched Pro off on day 7 and back on with no explanation.
-- Same signature and body as 20261213191000_billing.sql apart from the interval;
-- every caller (space_is_pro, space_billing_status, …) picks it up unchanged.
-- Mirror: PAST_DUE_GRACE_MS in src/lib/domain/entitlements.ts.
create or replace function private.subscription_entitles(s private.space_subscriptions) returns boolean
language sql stable set search_path = '' as $$
  select s.revoked_at is null and (
    s.status in ('active', 'trialing')
    or (s.status = 'past_due' and coalesce(s.past_due_since, now()) > now() - interval '14 days')
  );
$$;
