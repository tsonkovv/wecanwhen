#!/usr/bin/env node
/**
 * Creates the WeCanWhen Pro catalogue in a Stripe TEST-mode account (WCW-010).
 * Idempotent: prices are found by lookup key and reused; nothing is deleted.
 *
 *   STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup-test
 *   STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup-test -- --webhook-url https://<ref>.supabase.co/functions/v1/stripe-webhook
 *
 * The key is read from the environment only; never commit it. Live keys are refused:
 * live billing needs founder approval and its own runbook step.
 */
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!/^(sk|rk)_test_/.test(key)) {
  console.error("Refusing: STRIPE_SECRET_KEY must be a TEST key (sk_test_… or rk_test_…). Live billing needs founder approval.");
  process.exit(1);
}
const webhookUrl = (() => {
  const i = process.argv.indexOf("--webhook-url");
  return i > 0 ? process.argv[i + 1] : null;
})();

const stripe = new Stripe(key);

// Approved prices (founder brief 2026-12-13). Amounts in minor units; EU consumer prices include VAT.
const PRICES = [
  { lookup_key: "wcw_pro_monthly_eur", currency: "eur", unit_amount: 499, interval: "month", nickname: "Pro monthly (EUR)" },
  { lookup_key: "wcw_pro_annual_eur", currency: "eur", unit_amount: 3999, interval: "year", nickname: "Pro annual (EUR)" },
  { lookup_key: "wcw_pro_monthly_czk", currency: "czk", unit_amount: 9900, interval: "month", nickname: "Pro monthly (CZK)" },
  { lookup_key: "wcw_pro_annual_czk", currency: "czk", unit_amount: 79900, interval: "year", nickname: "Pro annual (CZK)" },
];

// Events the stripe-webhook function handles.
const EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.funds_withdrawn",
];

const existing = await stripe.prices.list({ lookup_keys: PRICES.map((p) => p.lookup_key), limit: 10, expand: ["data.product"] });
let product = existing.data.find((p) => typeof p.product === "object" && !p.product.deleted)?.product;
if (!product) {
  const found = await stripe.products.search({ query: "metadata['wcw_product']:'pro'" }).catch(() => ({ data: [] }));
  product = found.data[0] ?? (await stripe.products.create({
    name: "WeCanWhen Pro",
    description: "Pro for one shared space: up to 8 people. Everyone in the space benefits.",
    metadata: { wcw_product: "pro" },
  }));
}
console.log(`product  ${product.id}  ${product.name}`);

for (const p of PRICES) {
  const have = existing.data.find((x) => x.lookup_key === p.lookup_key);
  if (have) {
    const same = have.unit_amount === p.unit_amount && have.currency === p.currency && have.recurring?.interval === p.interval;
    console.log(`price    ${have.id}  ${p.lookup_key}  ${same ? "exists" : "EXISTS WITH DIFFERENT AMOUNT: check before selling"}`);
    continue;
  }
  const created = await stripe.prices.create({
    product: product.id,
    currency: p.currency,
    unit_amount: p.unit_amount,
    recurring: { interval: p.interval },
    lookup_key: p.lookup_key,
    nickname: p.nickname,
    tax_behavior: "inclusive",
  });
  console.log(`price    ${created.id}  ${p.lookup_key}  created`);
}

// Customer Portal: update card, see invoices, cancel at period end. No plan switching yet.
const portalFeatures = {
  payment_method_update: { enabled: true },
  invoice_history: { enabled: true },
  customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
  subscription_cancel: { enabled: true, mode: "at_period_end", proration_behavior: "none" },
  subscription_update: { enabled: false },
};
const defaults = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 });
if (defaults.data[0]) {
  await stripe.billingPortal.configurations.update(defaults.data[0].id, { features: portalFeatures });
  console.log(`portal   ${defaults.data[0].id}  default configuration updated`);
} else {
  const c = await stripe.billingPortal.configurations.create({ features: portalFeatures });
  console.log(`portal   ${c.id}  created (make it the default in the Stripe dashboard)`);
}

if (webhookUrl) {
  const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const hook = hooks.data.find((h) => h.url === webhookUrl);
  if (hook) {
    await stripe.webhookEndpoints.update(hook.id, { enabled_events: EVENTS });
    console.log(`webhook  ${hook.id}  exists, events updated (its signing secret is in the dashboard)`);
  } else {
    const h = await stripe.webhookEndpoints.create({ url: webhookUrl, enabled_events: EVENTS, description: "WeCanWhen billing (test)" });
    console.log(`webhook  ${h.id}  created`);
    console.log("Set this as the STRIPE_WEBHOOK_SECRET secret of the Edge Functions now; Stripe shows it only once here:");
    console.log(h.secret);
  }
}
console.log("Done (test mode).");
