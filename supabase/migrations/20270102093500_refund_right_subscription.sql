-- WCW-265 (app issue 459, brain T-134): a full refund ends Pro only for the
-- subscription that payment paid for.
--
-- Until now billing_revoke_for_refund() took the customer's newest subscription
-- older than the charge. That was right while a person could pay for one space.
-- Since 20261221153000_pro_each_space.sql they can pay for several, and then
-- giving back a later payment for the older space ended Pro in the newer one and
-- cancelled it.
--
-- The stripe-webhook function now asks Stripe which subscription's invoice the
-- refunded payment paid and names that subscription here. Nothing is guessed: an
-- id we don't know changes nothing and returns null, and the webhook logs it.
--
-- Additive. Apply this first, then deploy stripe-webhook: the old function stays
-- for the webhook that is live until then. Nothing calls it afterwards, and a
-- later migration can drop it.
create or replace function public.billing_revoke_subscription_for_refund(p_subscription text, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  update private.space_subscriptions
     set revoked_at = coalesce(revoked_at, now()), revoke_reason = coalesce(revoke_reason, p_reason)
   where stripe_subscription_id = p_subscription
  returning stripe_subscription_id into v;
  return v;
end $$;
revoke execute on function public.billing_revoke_subscription_for_refund(text, text) from public, anon, authenticated;
grant execute on function public.billing_revoke_subscription_for_refund(text, text) to service_role;
