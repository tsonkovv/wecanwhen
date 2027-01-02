/**
 * One-time Stripe catalogue setup for live (or test) billing (WCW-124, T-001).
 *
 * Runtime-neutral like billing.ts: the billing-setup Edge Function wires the
 * real Stripe SDK, tests wire a fake. Idempotent: prices are found by lookup
 * key and reused, the webhook is found by URL, nothing is deleted.
 *
 * What it sells is the WCW-D86 ladder: monthly and yearly list (_v2 keys) and
 * the founding yearly (the old €39.99 / 799 Kč keys), plus US dollars at the
 * euro numbers (WCW-D89). The founding lifetime (early-bird and full) is
 * created only when `lifetime` is true (founder's legal OK on its terms first).
 * Without its price in Stripe, checkout answers "not on sale" for lifetime.
 */
// No imports, so the Next typecheck can follow the unit test here; the caller
// passes billing.ts's PRO_PRICES and LIFETIME_PRICES as the catalogue.
type ProLookupKey =
  | "wcw_pro_monthly_eur" | "wcw_pro_annual_eur" | "wcw_pro_monthly_czk" | "wcw_pro_annual_czk"
  | "wcw_pro_monthly_v2_eur" | "wcw_pro_annual_v2_eur" | "wcw_pro_monthly_v2_czk" | "wcw_pro_annual_v2_czk"
  | "wcw_pro_monthly_v2_usd" | "wcw_pro_annual_v2_usd" | "wcw_pro_annual_usd";
type LifetimeLookupKey =
  | "wcw_pro_lifetime_eur" | "wcw_pro_lifetime_czk" | "wcw_pro_lifetime_usd"
  | "wcw_pro_lifetime_early_eur" | "wcw_pro_lifetime_early_czk" | "wcw_pro_lifetime_early_usd";
type GiftLookupKey = "wcw_gift_year_eur" | "wcw_gift_year_czk" | "wcw_gift_year_usd";

/** billing.ts's PRO_PRICES and LIFETIME_PRICES (amounts in minor units). */
export interface Catalogue {
  pro: Record<ProLookupKey, { interval: string; currency: string; amountMinor: number }>;
  lifetime: Record<LifetimeLookupKey, { currency: string; amountMinor: number }>;
  /** billing.ts's GIFT_PRICES: one-time gift of a founding year (WCW-165). */
  gift?: Record<GiftLookupKey, { currency: string; amountMinor: number }>;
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
  "charge.dispute.created",
  "charge.dispute.funds_withdrawn",
] as const;

/** Ladder prices on sale (WCW-D86). Lifetime is added only with legal OK. */
export const LADDER_KEYS: ProLookupKey[] = [
  "wcw_pro_monthly_v2_eur",
  "wcw_pro_annual_v2_eur",
  "wcw_pro_annual_eur",
  "wcw_pro_monthly_v2_czk",
  "wcw_pro_annual_v2_czk",
  "wcw_pro_annual_czk",
  "wcw_pro_monthly_v2_usd",
  "wcw_pro_annual_v2_usd",
  "wcw_pro_annual_usd",
];
/** WCW-D89: early-bird (first 100 places) and full founding lifetime. */
export const LIFETIME_KEYS: LifetimeLookupKey[] = [
  "wcw_pro_lifetime_early_eur",
  "wcw_pro_lifetime_early_czk",
  "wcw_pro_lifetime_early_usd",
  "wcw_pro_lifetime_eur",
  "wcw_pro_lifetime_czk",
  "wcw_pro_lifetime_usd",
];

/** WCW-165: gift of a founding year, paid once. Created only with WCW_GIFTS_APPROVED=true. */
export const GIFT_KEYS: GiftLookupKey[] = ["wcw_gift_year_eur", "wcw_gift_year_czk", "wcw_gift_year_usd"];

const NICKNAMES: Record<ProLookupKey | LifetimeLookupKey | GiftLookupKey, string> = {
  wcw_gift_year_eur: "Gift: a founding year of Pro (EUR)",
  wcw_gift_year_czk: "Gift: a founding year of Pro (CZK)",
  wcw_gift_year_usd: "Gift: a founding year of Pro (USD)",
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
  wcw_pro_monthly_v2_usd: "Pro monthly (USD)",
  wcw_pro_annual_v2_usd: "Pro yearly (USD)",
  wcw_pro_annual_usd: "Pro yearly founding (USD)",
  wcw_pro_lifetime_usd: "Pro founding lifetime (USD)",
  wcw_pro_lifetime_early_eur: "Pro founding lifetime early-bird (EUR)",
  wcw_pro_lifetime_early_czk: "Pro founding lifetime early-bird (CZK)",
  wcw_pro_lifetime_early_usd: "Pro founding lifetime early-bird (USD)",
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

function wanted(c: Catalogue, key: ProLookupKey | LifetimeLookupKey | GiftLookupKey) {
  if (c.gift && key in c.gift) {
    const g = c.gift[key as GiftLookupKey];
    return { currency: g.currency.toLowerCase(), unitAmount: g.amountMinor, interval: null };
  }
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
  opts: { webhookUrl: string; lifetime: boolean; gifts?: boolean; catalogue: Catalogue },
): Promise<SetupResult> {
  if (!/^https:\/\/[^/]+\/functions\/v1\/stripe-webhook$/.test(opts.webhookUrl)) {
    throw new Error("webhook URL must be the project's https …/functions/v1/stripe-webhook");
  }
  if (opts.gifts && !opts.catalogue.gift) throw new Error("gift prices missing from the catalogue");
  const keys: (ProLookupKey | LifetimeLookupKey | GiftLookupKey)[] = [
    ...LADDER_KEYS, ...(opts.lifetime ? LIFETIME_KEYS : []), ...(opts.gifts ? GIFT_KEYS : []),
  ];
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

/**
 * The page the founder sees once, as plain text (Supabase serves function
 * responses to browsers as text/plain, so HTML would show as code). Shows the
 * webhook signing secret only when the webhook was just created.
 */
export function setupPage(r: SetupResult): string {
  const lines = [
    `Stripe is set up (${r.livemode ? "LIVE mode" : "test mode"})`,
    "",
  ];
  if (r.problems.length) lines.push("FIX BEFORE SELLING:", ...r.problems.map((p) => `- ${p}`), "");
  lines.push("Prices:", ...r.prices.map((p) => `- ${p.lookupKey}: ${p.state}`), "");
  lines.push(`Customer portal: ${r.portalId}`, `Webhook: ${r.webhook.id} (${r.webhook.state})`, "");
  if (r.webhook.secret) {
    lines.push(
      "LAST STEP: copy the code on the next line. Stripe shows it only once.",
      r.webhook.secret,
      "In Supabase -> Edge Functions -> Secrets, add it as STRIPE_WEBHOOK_SECRET. Then delete WCW_SETUP_TOKEN.",
      "Don't paste it in chat or GitHub.",
    );
  } else {
    lines.push(
      "The webhook already existed, so its code is not shown again.",
      "If STRIPE_WEBHOOK_SECRET is not set yet: Stripe -> Developers -> Webhooks -> this webhook -> reveal or roll the signing secret, and add it in Supabase.",
    );
  }
  return lines.join("\n") + "\n";
}
