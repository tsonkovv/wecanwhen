/**
 * Plan intent counting (WCW-184, Muse P0-2): the founders' switch. Counting the
 * pricing and checkout steps adds one sentence to the privacy page (it follows
 * this switch, in its own PR), and needs 20261220090000_plan_intent.sql applied on live. Off
 * until Plamen OKs both. Steps (aggregate, one number per step per day, the
 * same cookieless counter as Free Together, WCW-D49):
 *   pricing_view          the pricing section came into view
 *   plan_free / plan_monthly / plan_annual / plan_lifetime   a plan button was tapped
 *   intent_gate           the sign-up screen was shown with a paid plan on it
 *   intent_signup_done    an account was made with a paid plan on it
 *   checkout_view         "Before you pay" was shown to someone who can pay
 *   intent_checkout_view  ... with the plan carried from pricing
 * Sign-up start/finish without a plan stay signup_cta / signup_done (WCW-105);
 * trial_started and opened checkouts are already counted on the server.
 * No framework imports.
 */
export const PLAN_COUNT_ON = false;
