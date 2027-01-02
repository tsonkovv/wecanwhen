// GET ?token=… → one-time Stripe setup page for the founder (WCW-124, T-001).
// Creates the WCW-D86 prices, the Customer Portal settings and the webhook in
// the Stripe account whose key is in STRIPE_SECRET_KEY, and shows the webhook
// signing secret once. Gate: WCW_SETUP_TOKEN (a long random secret set in
// Supabase). Without it the function answers 404. Delete the function, or
// unset the token, once setup is done.
//   WCW_LIFETIME_APPROVED=true also creates the founding lifetime prices
//   (only after the founder's legal OK on the lifetime terms).
//   WCW_GIFTS_APPROVED=true also creates the one-time gift-year prices (WCW-165,
//   only after the founder approves gift prices and terms).
import Stripe from "npm:stripe@23";
import { GIFT_PRICES, LIFETIME_PRICES, PRO_PRICES } from "../_shared/billing.ts";
import { runStripeSetup, sameToken, setupPage, type SetupStripe } from "../_shared/stripeSetup.ts";

const headers = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex",
};
const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

Deno.serve(async (req) => {
  const expected = Deno.env.get("WCW_SETUP_TOKEN") ?? "";
  const given = new URL(req.url).searchParams.get("token") ?? "";
  if (req.method !== "GET" || expected.length < 32 || !sameToken(given, expected)) return notFound();

  const key = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  // Standard (sk_) or restricted (rk_) keys; see engineering/BILLING.md for a restricted key's permissions.
  if (!/^(sk|rk)_(live|test)_/.test(key)) {
    return new Response("STRIPE_SECRET_KEY is missing or not a Stripe secret key. Add the sk_live_... (or rk_live_...) key in Supabase -> Edge Functions -> Secrets, then open this link again.\n", { status: 400, headers });
  }
  const stripe = new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
  const api: SetupStripe = {
    livemode: /^(sk|rk)_live_/.test(key),
    async listPrices(keys) {
      // Stripe accepts at most 10 lookup_keys per list call, so ask in chunks.
      const found: Stripe.Price[] = [];
      for (let i = 0; i < keys.length; i += 10) {
        const r = await stripe.prices.list({ lookup_keys: keys.slice(i, i + 10), active: true, limit: 100 });
        found.push(...r.data);
      }
      return found.map((p) => ({
        id: p.id,
        lookupKey: p.lookup_key ?? "",
        unitAmount: p.unit_amount,
        currency: p.currency,
        interval: p.recurring?.interval ?? null,
        productId: typeof p.product === "string" ? p.product : p.product?.id ?? null,
      }));
    },
    async findProduct() {
      const r = await stripe.products.search({ query: "metadata['wcw_product']:'pro'" }).catch(() => ({ data: [] as Stripe.Product[] }));
      return r.data[0]?.id ?? null;
    },
    async createProduct() {
      const p = await stripe.products.create({
        name: "WeCanWhen Pro",
        description: "Pro for one shared group. Everyone in the group benefits.",
        metadata: { wcw_product: "pro" },
      });
      return p.id;
    },
    async createPrice(p) {
      const created = await stripe.prices.create({
        product: p.productId,
        currency: p.currency,
        unit_amount: p.unitAmount,
        lookup_key: p.lookupKey,
        nickname: p.nickname,
        tax_behavior: "inclusive", // EU consumer prices include VAT
        ...(p.interval ? { recurring: { interval: p.interval } } : {}),
      });
      return created.id;
    },
    async configurePortal() {
      // Update card, see invoices, cancel at period end. No plan switching yet.
      const features = {
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] as Stripe.BillingPortal.ConfigurationCreateParams.Features.CustomerUpdate.AllowedUpdate[] },
        subscription_cancel: { enabled: true, mode: "at_period_end" as const, proration_behavior: "none" as const },
        subscription_update: { enabled: false },
      };
      const d = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 });
      if (d.data[0]) {
        await stripe.billingPortal.configurations.update(d.data[0].id, { features });
        return d.data[0].id;
      }
      return (await stripe.billingPortal.configurations.create({ features })).id;
    },
    async findWebhook(url) {
      const r = await stripe.webhookEndpoints.list({ limit: 100 });
      return r.data.find((h) => h.url === url)?.id ?? null;
    },
    async updateWebhook(id, events) {
      await stripe.webhookEndpoints.update(id, { enabled_events: [...events] as Stripe.WebhookEndpointUpdateParams.EnabledEvent[] });
    },
    async createWebhook(url, events, description) {
      const h = await stripe.webhookEndpoints.create({
        url,
        enabled_events: [...events] as Stripe.WebhookEndpointCreateParams.EnabledEvent[],
        description,
      });
      return { id: h.id, secret: h.secret ?? "" };
    },
  };
  try {
    const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
    const result = await runStripeSetup(api, {
      webhookUrl: `${supabaseUrl}/functions/v1/stripe-webhook`,
      lifetime: Deno.env.get("WCW_LIFETIME_APPROVED") === "true",
      gifts: Deno.env.get("WCW_GIFTS_APPROVED") === "true",
      catalogue: { pro: PRO_PRICES, lifetime: LIFETIME_PRICES, gift: GIFT_PRICES },
    });
    return new Response(setupPage(result), { status: 200, headers });
  } catch (e) {
    console.error("billing-setup failed", e instanceof Error ? e.message : e);
    const msg = e instanceof Error ? e.message : "unknown error";
    return new Response(`Setup failed: ${msg}\nNothing was charged. Tell Claude what this says.\n`, { status: 500, headers });
  }
});
