/**
 * One-time Stripe catalogue setup for live (or test) billing (WCW-124, T-001).
 *
 * Runtime-neutral like billing.ts: the billing-setup Edge Function wires the
 * real Stripe SDK, tests wire a fake. Idempotent: prices are found by lookup
 * key and reused, the webhook is found by URL, nothing is deleted.
 *
 * What it sells is the WCW-D86 ladder: monthly and yearly list (_v2 keys) and
 * the founding yearly (the old €39.99 / 799 Kč keys). The founding lifetime is
 * created only when `lifetime` is true (founder's legal OK on its terms first).
 * Without its price in Stripe, checkout answers "not on sale" for lifetime.
 */
// No imports, so the Next typecheck can follow the unit test here; the caller
// passes billing.ts's PRO_PRICES and LIFETIME_PRICES as the catalogue.
type ProLookupKey =
  | "wcw_pro_monthly_eur" | "wcw_pro_annual_eur" | "wcw_pro_monthly_czk" | "wcw_pro_annual_czk"
  | "wcw_pro_monthly_v2_eur" | "wcw_pro_annual_v2_eur" | "wcw_pro_monthly_v2_czk" | "wcw_pro_annual_v2_czk";
type LifetimeLookupKey = "wcw_pro_lifetime_eur" | "wcw_pro_lifetime_czk";

/** billing.ts's PRO_PRICES and LIFETIME_PRICES (amounts in minor units). */
export interface Catalogue {
  pro: Record<ProLookupKey, { interval: string; currency: string; amountMinor: number }>;
  lifetime: Record<LifetimeLookupKey, { currency: string; amountMinor: number }>;
}

/** Events the stripe-webhook function handles. Keep in step with webhookHandler. */
export const WEBHOOK_EVENTS = [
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
] as const;

/** Ladder prices on sale (WCW-D86). Lifetime is added only with legal OK. */
export const LADDER_KEYS: ProLookupKey[] = [
  "wcw_pro_monthly_v2_eur",
  "wcw_pro_annual_v2_eur",
  "wcw_pro_annual_eur",
  "wcw_pro_monthly_v2_czk",
  "wcw_pro_annual_v2_czk",
  "wcw_pro_annual_czk",
];
export const LIFETIME_KEYS: LifetimeLookupKey[] = ["wcw_pro_lifetime_eur", "wcw_pro_lifetime_czk"];

const NICKNAMES: Record<ProLookupKey | LifetimeLookupKey, string> = {
  wcw_pro_monthly_eur: "Pro monthly (EUR, launch)",
  wcw_pro_annual_eur: "Pro yearly founding (EUR)",
  wcw_pro_monthly_czk: "Pro monthly (CZK, launch)",
  wcw_pro_annual_czk: "Pro yearly founding (CZK)",
  wcw_pro_monthly_v2_eur: "Pro monthly (EUR)",
  wcw_pro_annual_v2_eur: "Pro yearly (EUR)",
  wcw_pro_monthly_v2_czk: "Pro monthly (CZK)",
  wcw_pro_annual_v2_czk: "Pro yearly (CZK)",
  wcw_pro_lifetime_eur: "Pro founding lifetime (EUR)",
  wcw_pro_lifetime_czk: "Pro founding lifetime (CZK)",
};

export interface ExistingPrice {
  id: string;
  lookupKey: string;
  unitAmount: number | null;
  currency: string;
  interval: string | null;
  productId: string | null;
}
export interface NewPrice {
  productId: string;
  lookupKey: string;
  currency: string;
  unitAmount: number;
  interval: "month" | "year" | null;
  nickname: string;
}

/** The few Stripe calls setup needs. */
export interface SetupStripe {
  livemode: boolean;
  listPrices(lookupKeys: string[]): Promise<ExistingPrice[]>;
  findProduct(): Promise<string | null>;
  createProduct(): Promise<string>;
  createPrice(p: NewPrice): Promise<string>;
  /** Updates the default portal configuration, or creates one. Returns its id. */
  configurePortal(): Promise<string>;
  findWebhook(url: string): Promise<string | null>;
  updateWebhook(id: string, events: readonly string[]): Promise<void>;
  createWebhook(url: string, events: readonly string[], description: string): Promise<{ id: string; secret: string }>;
}

export interface SetupResult {
  livemode: boolean;
  productId: string;
  prices: { lookupKey: string; id: string; state: "created" | "exists" | "mismatch" }[];
  portalId: string;
  webhook: { id: string; state: "created" | "exists"; secret?: string };
  /** True when some price exists with a different amount: do not sell until fixed. */
  problems: string[];
}

function wanted(c: Catalogue, key: ProLookupKey | LifetimeLookupKey) {
  if (key in c.pro) {
    const p = c.pro[key as ProLookupKey];
    if (p.interval !== "month" && p.interval !== "year") throw new Error(`bad interval for ${key}`);
    return { currency: p.currency.toLowerCase(), unitAmount: p.amountMinor, interval: p.interval as "month" | "year" };
  }
  const l = c.lifetime[key as LifetimeLookupKey];
  return { currency: l.currency.toLowerCase(), unitAmount: l.amountMinor, interval: null };
}

export async function runStripeSetup(
  s: SetupStripe,
  opts: { webhookUrl: string; lifetime: boolean; catalogue: Catalogue },
): Promise<SetupResult> {
  if (!/^https:\/\/[^/]+\/functions\/v1\/stripe-webhook$/.test(opts.webhookUrl)) {
    throw new Error("webhook URL must be the project's https …/functions/v1/stripe-webhook");
  }
  const keys: (ProLookupKey | LifetimeLookupKey)[] = [...LADDER_KEYS, ...(opts.lifetime ? LIFETIME_KEYS : [])];
  const existing = await s.listPrices(keys);
  const productId =
    existing.find((p) => p.productId)?.productId ?? (await s.findProduct()) ?? (await s.createProduct());

  const prices: SetupResult["prices"] = [];
  const problems: string[] = [];
  for (const key of keys) {
    const w = wanted(opts.catalogue, key);
    const have = existing.find((p) => p.lookupKey === key);
    if (have) {
      const same = have.unitAmount === w.unitAmount && have.currency === w.currency && have.interval === w.interval;
      prices.push({ lookupKey: key, id: have.id, state: same ? "exists" : "mismatch" });
      if (!same) problems.push(`${key} exists in Stripe with a different amount or interval: archive it in Stripe and run setup again`);
      continue;
    }
    const id = await s.createPrice({ productId, lookupKey: key, nickname: NICKNAMES[key], ...w });
    prices.push({ lookupKey: key, id, state: "created" });
  }

  const portalId = await s.configurePortal();

  const hookId = await s.findWebhook(opts.webhookUrl);
  let webhook: SetupResult["webhook"];
  if (hookId) {
    await s.updateWebhook(hookId, WEBHOOK_EVENTS);
    webhook = { id: hookId, state: "exists" };
  } else {
    const h = await s.createWebhook(opts.webhookUrl, WEBHOOK_EVENTS, `WeCanWhen billing (${s.livemode ? "live" : "test"})`);
    webhook = { id: h.id, state: "created", secret: h.secret };
  }
  return { livemode: s.livemode, productId, prices, portalId, webhook, problems };
}

/** Constant-time string comparison for the setup token. */
export function sameToken(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page the founder sees once. Shows the webhook signing secret only when just created. */
export function setupPage(r: SetupResult): string {
  const rows = r.prices
    .map((p) => `<li><code>${esc(p.lookupKey)}</code> ${esc(p.state)}</li>`)
    .join("");
  const secret = r.webhook.secret
    ? `<h2>Last step: copy this code</h2>
<p>Stripe shows it only once. In Supabase → Edge Functions → Secrets, add it as <code>STRIPE_WEBHOOK_SECRET</code>. Don't paste it in chat or GitHub.</p>
<p><input readonly style="width:100%;font:16px monospace;padding:8px" value="${esc(r.webhook.secret)}" onclick="this.select()"></p>`
    : `<p>The webhook already existed, so its code is not shown again. If <code>STRIPE_WEBHOOK_SECRET</code> is not set yet, open the webhook in Stripe (Developers → Webhooks), reveal or roll its signing secret, and add it in Supabase.</p>`;
  const problems = r.problems.length
    ? `<h2 style="color:#b00">Fix before selling</h2><ul>${r.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`
    : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>WeCanWhen billing setup</title></head>
<body style="font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px">
<h1>Stripe is set up (${r.livemode ? "LIVE mode" : "test mode"})</h1>
${problems}
<p>Prices:</p><ul>${rows}</ul>
<p>Customer portal: ${esc(r.portalId)}. Webhook: ${esc(r.webhook.id)} (${esc(r.webhook.state)}).</p>
${secret}
</body></html>`;
}
