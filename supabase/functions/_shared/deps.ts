// Deno-only wiring of the billing core to Stripe and Supabase.
// Secrets come from Edge Function environment variables, never from the repo:
//   STRIPE_SECRET_KEY        sk_/rk_ key (live sk_live_/rk_live_ refused unless BILLING_LIVE_MODE=true)
//   STRIPE_WEBHOOK_SECRET    whsec_…
//   APP_ORIGIN               https://wecanwhen.app
//   APP_EXTRA_ORIGINS        optional, comma-separated (local dev)
//   BILLING_LIVE_MODE        "true" only after founder approval
//   WCW_PRICE_LADDER         "on" sells the WCW-D86 ladder (founding, lifetime); unset = launch prices
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import Stripe from "npm:stripe@23";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  BillingError,
  fromDbError,
  type BillingConfig,
  type BillingStore,
  type StripeCheckoutSessionLike,
  type StripeEventLike,
  type StripeGateway,
  type StripeInvoicePaymentLike,
  type StripeSubscriptionLike,
  type UserScope,
} from "./billing.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};

export const config: BillingConfig = {
  appOrigin: env("APP_ORIGIN"),
  allowedOrigins: (Deno.env.get("APP_EXTRA_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  liveMode: Deno.env.get("BILLING_LIVE_MODE") === "true",
  ladder: Deno.env.get("WCW_PRICE_LADDER") === "on",
  gifts: Deno.env.get("WCW_GIFTS") === "on",
};

const secret = env("STRIPE_SECRET_KEY");
if (/^(sk|rk)_live_/.test(secret) && !config.liveMode) throw new Error("live Stripe key refused: BILLING_LIVE_MODE is not enabled");

const stripeClient = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });
const cryptoProvider = Stripe.createSubtleCryptoProvider();

export const stripe: StripeGateway = {
  async retrieveSubscription(id) {
    return (await stripeClient.subscriptions.retrieve(id)) as unknown as StripeSubscriptionLike;
  },
  async subscriptionsOf(customerId) {
    return (await stripeClient.subscriptions.list({ customer: customerId, limit: 100 })).data as unknown as StripeSubscriptionLike[];
  },
  async subscriptionsForSpace(spaceId) {
    const r = await stripeClient.subscriptions.search({ query: `metadata['wcw_space_id']:'${spaceId}'`, limit: 100 });
    return r.data as unknown as StripeSubscriptionLike[];
  },
  async checkoutSessionsOf(customerId) {
    return (await stripeClient.checkout.sessions.list({ customer: customerId, limit: 100 })).data as unknown as StripeCheckoutSessionLike[];
  },
  async expireCheckoutSession(id) {
    await stripeClient.checkout.sessions.expire(id);
  },
  async retrieveCheckoutSession(id) {
    return (await stripeClient.checkout.sessions.retrieve(id, { expand: ["line_items.data.price", "payment_intent.latest_charge"] })) as unknown as StripeCheckoutSessionLike;
  },
  async cancelSubscriptionNow(id) {
    await stripeClient.subscriptions.cancel(id, { prorate: false, invoice_now: false });
  },
  async invoicesPaidBy(paymentIntentId) {
    const r = await stripeClient.invoicePayments.list({
      payment: { type: "payment_intent", payment_intent: paymentIntentId },
      expand: ["data.invoice"],
      limit: 100,
    });
    return r.data.map((p) => p.invoice) as unknown as Record<string, unknown>[];
  },
  async paymentsOf(subscriptionId, wanted) {
    // Newest first: one page is years of renewals.
    const invoices = await stripeClient.invoices.list({ subscription: subscriptionId, status: "paid", limit: 100 });
    // Asked per invoice: Stripe expands four levels at most, and seen from the invoices list the charge is six down.
    const pages = await Promise.all(invoices.data.filter(wanted).map((invoice) =>
      stripeClient.invoicePayments.list({ invoice: invoice.id, status: "paid", expand: ["data.payment.payment_intent.latest_charge"], limit: 100 })));
    return pages.flatMap((page) => page.data) as unknown as StripeInvoicePaymentLike[];
  },
  async priceIdForLookupKey(key) {
    const r = await stripeClient.prices.list({ lookup_keys: [key], active: true, limit: 1 });
    return r.data[0]?.id ?? null;
  },
  async createCustomer(userId, idempotencyKey) {
    // No name or email needed here: Checkout collects what Stripe requires.
    const c = await stripeClient.customers.create({ metadata: { wcw_user_id: userId } }, { idempotencyKey });
    return c.id;
  },
  async createCheckoutSession(p, idempotencyKey) {
    const meta = { wcw_space_id: p.spaceId, wcw_sponsor_id: p.sponsorId };
    const s = await stripeClient.checkout.sessions.create(
      {
        mode: p.mode,
        customer: p.customer,
        line_items: [{ price: p.priceId, quantity: 1 }],
        client_reference_id: p.spaceId,
        metadata: meta,
        // Recurring: the subscription carries the space. One-time (lifetime): the payment does.
        ...(p.mode === "subscription" ? { subscription_data: { metadata: meta, description: p.description } } : { payment_intent_data: { metadata: meta } }),
        // In-page Payment Element (WCW-130): no Stripe page to come back from, so a return URL only.
        ...(p.ui === "elements"
          ? { ui_mode: "elements" as const, return_url: p.returnUrl }
          : { success_url: p.successUrl, cancel_url: p.cancelUrl }),
        expires_at: p.expiresAt,
        customer_update: { address: "auto", name: "auto" },
        billing_address_collection: "auto",
        locale: "auto",
      },
      { idempotencyKey },
    );
    if (p.ui === "elements") {
      if (!s.client_secret) throw new Error("checkout session has no client secret");
      return { id: s.id, clientSecret: s.client_secret };
    }
    if (!s.url) throw new Error("checkout session has no url");
    return { id: s.id, url: s.url };
  },
  async createGiftCheckoutSession(p, idempotencyKey) {
    // No space yet: the gift is stored by the webhook and redeemed later by code.
    const meta = { wcw_gift: p.kind, wcw_buyer_id: p.buyerId };
    const s = await stripeClient.checkout.sessions.create(
      {
        mode: "payment",
        customer: p.customer,
        line_items: [{ price: p.priceId, quantity: 1 }],
        client_reference_id: p.buyerId,
        metadata: meta,
        payment_intent_data: { metadata: meta },
        success_url: p.successUrl,
        cancel_url: p.cancelUrl,
        expires_at: p.expiresAt,
        customer_update: { address: "auto", name: "auto" },
        billing_address_collection: "auto",
        locale: "auto",
      },
      { idempotencyKey },
    );
    if (!s.url) throw new Error("checkout session has no url");
    return { url: s.url };
  },
  async createPortalSession(customerId, returnUrl, flow) {
    const s = await stripeClient.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
      // Update card (WCW-D117): open Stripe's card form directly, then back to the Pro page.
      ...(flow === "payment_method_update" ? { flow_data: { type: "payment_method_update" as const } } : {}),
    });
    return { url: s.url };
  },
};

export async function verifyStripeEvent(raw: string, signature: string): Promise<StripeEventLike> {
  return (await stripeClient.webhooks.constructEventAsync(
    raw, signature, env("STRIPE_WEBHOOK_SECRET"), undefined, cryptoProvider,
  )) as unknown as StripeEventLike;
}

const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}

export const store: BillingStore = {
  beginEvent: (id, type, created) => rpc("billing_begin_event", { p_id: id, p_type: type, p_created: created }),
  finishEvent: (id, outcome, error) => rpc("billing_finish_event", { p_id: id, p_outcome: outcome, p_error: error ?? null }),
  applySubscription: (snapshot) => rpc("billing_apply_subscription", { p: snapshot }),
  revokeSubscriptionForRefund: (id, reason) => rpc("billing_revoke_subscription_for_refund", { p_subscription: id, p_reason: reason }),
  applyLifetime: (pass) => rpc("billing_apply_lifetime", { p: pass }),
  revokeLifetimeForRefund: (pi, reason) => rpc("billing_revoke_lifetime_for_refund", { p_payment_intent: pi, p_reason: reason }),
  applyGift: (gift) => rpc("billing_apply_gift", { p: gift }),
  revokeGiftForRefund: (pi, reason) => rpc("billing_revoke_gift_for_refund", { p_payment_intent: pi, p_reason: reason }),
  foundingStatus: () => rpc("billing_founding_status", {}),
  getCustomer: (userId) => rpc("billing_get_customer", { p_user: userId }),
  linkCustomer: (userId, customerId) => rpc("billing_link_customer", { p_user: userId, p_customer: customerId }),
};

/** Verifies the caller's access token, then queries AS them so RLS and auth.uid() apply. */
export async function userScope(token: string): Promise<UserScope> {
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new BillingError(401, "Sign in first", "unauthenticated");
  const asUser = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return {
    userId: data.user.id,
    async checkoutEligibility(spaceId) {
      const { data: r, error: e } = await asUser.rpc("billing_checkout_eligibility", { p_space: spaceId });
      if (e) throw fromDbError(e);
      return r;
    },
    async giftEligibility() {
      const { data: r, error: e } = await asUser.rpc("gift_checkout_eligibility");
      if (e) throw fromDbError(e);
      return r;
    },
  };
}
