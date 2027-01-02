/**
 * Client side of WCW-010. The browser never decides who has Pro: it only asks
 * the Edge Functions for a Stripe-hosted page and reads status the server
 * computed. Off unless NEXT_PUBLIC_BILLING_ENABLED=true at build time, so the
 * free app can launch without billing.
 */

import { parseCloudConfig } from "./cloud/config";
import { PLAN_LIMITS, pastDueGraceEnds } from "./domain/entitlements";
import { LADDER_ON, LADDER_PRICES, lifetimePrice, offerMoment, perMonth, primaryCurrency, yearlySaving } from "./domain/priceLadder";
import { trialPhase, type ProExperimentState } from "./domain/proExperiment";
import { activeLang, tr, type Lang } from "./i18n";
import type { ProLine } from "./proStatusLine";
import type { PaymentProblem } from "./proSpaces";

export type Plan = "monthly" | "annual";
/** What Checkout can sell. The founding plans need the price ladder on server and client (WCW-121). */
export type CheckoutPlan = Plan | "foundingAnnual" | "lifetime";
export type BillingCurrency = "EUR" | "CZK" | "USD";

export const PRO_MEMBER_CAP = PLAN_LIMITS.pro.membersPerSharedSpace;

/** The two plain prices for one currency. What a year costs right now is `yearlyDeal`: it needs the server's count. */
export interface ProPrices { monthly: string; annual: string }

/**
 * The approved D34 prices, shown until the ladder is switched on. There is no
 * D34 dollar price (USD arrived with the ladder, WCW-D89): the USD row only
 * keeps the type whole and mirrors the euro numbers; checkout refuses it.
 */
const D34_PRICES: Record<BillingCurrency, Record<Plan, number>> = { EUR: { monthly: 4.99, annual: 39.99 }, CZK: { monthly: 99, annual: 799 }, USD: { monthly: 4.99, annual: 39.99 } };

/**
 * Which currency the Pro page opens with (WCW-D89/D97, WCW-190): Czech → koruna,
 * another EU country → euro, everyone else → dollars. Country from the device
 * time zone first, then the browser's languages ("de-AT" → AT); see primaryCurrency.
 */
export function visitorCurrency(
  lang: string,
  languages: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language],
  timeZone: string | null = deviceTimeZone(),
): BillingCurrency {
  const region = languages.map((l) => /^[a-z]{2,3}[-_]([a-z]{2})\b/i.exec(l ?? "")?.[1]).find(Boolean) ?? null;
  return primaryCurrency(lang, region, timeZone);
}

/** The device's IANA time zone ("Europe/Prague"), or null where the browser hides it. */
function deviceTimeZone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null; } catch { return null; }
}

/**
 * A price as people write it in the app language: "€59.99" / "$59.99" in
 * English, "59,99 €" / "59,99 $" in Czech, Polish, Ukrainian and Bulgarian, and
 * "1 190 Kč" everywhere (crowns are only ever written the Czech way).
 */
export function money(c: BillingCurrency, amount: number, lang: Lang = activeLang()): string {
  const whole = Number.isInteger(amount);
  const fixed = whole ? String(amount) : amount.toFixed(2);
  const [int, dec] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0"); // an amount never breaks over two lines (WCW-252)
  if (c === "CZK") return `${grouped}${dec ? `,${dec}` : ""}\u00a0Kč`;
  const sign = c === "USD" ? "$" : "€";
  if (lang === "en") return `${sign}${int}${dec ? `.${dec}` : ""}`;
  return `${grouped}${dec ? `,${dec}` : ""}\u00a0${sign}`;
}

/**
 * Prices for the Pro page (T-061). With the price ladder switched on (WCW-D86,
 * `LADDER_ON` in domain/priceLadder.ts) they come from the ladder; until then
 * the approved D34 prices stay. Founding and lifetime offers are not part of
 * this: they need the server's count of places left.
 */
export function proPrices(c: BillingCurrency, ladder = LADDER_ON, lang?: Lang): ProPrices {
  const p = (ladder ? LADDER_PRICES : D34_PRICES)[c];
  return { monthly: money(c, p.monthly, lang), annual: money(c, p.annual, lang) };
}

/** What a year of Pro costs right now, in the words every screen uses. */
export interface YearlyDeal {
  /** The founding price is open: the yearly button buys that one. */
  founding: boolean;
  /** What is charged today. */
  price: string;
  perMonth: string;
  /** Against twelve monthly payments: both can be bought today. */
  saving: string;
  /** The yearly price after the founding places or date; null when it is already that. */
  later: string | null;
}

/**
 * The one yearly price (WCW-252). The Pro page, the locked-feature sheet and the offers after a
 * kept plan each worked it out for themselves, and said 1 190, 799 and "from 66" Kč for the same
 * thing. Null while the server's count is unknown: then no yearly price is said at all.
 */
export function yearlyDeal(c: BillingCurrency, f: FoundingStatus | null, lang?: Lang): YearlyDeal | null {
  if (LADDER_ON && !f) return null;
  const founding = foundingOffers(f).annual;
  const p = LADDER_ON ? LADDER_PRICES[c] : D34_PRICES[c];
  const now = founding ? LADDER_PRICES[c].foundingAnnual : p.annual;
  return {
    founding,
    price: money(c, now, lang),
    perMonth: money(c, perMonth(c, now), lang),
    saving: money(c, yearlySaving(p.monthly, now), lang),
    later: founding ? money(c, p.annual, lang) : null,
  };
}

/**
 * The lifetime pass is shown only after Plamen's legal OK on its terms
 * (given 2026-12-16 15:44 UTC, brain T-061; wording on /terms). On together with
 * the D89 early-bird step, so the first 100 places sell at €99 / $99 / 1 990 Kč.
 * The server still sells it only once WCW_LIFETIME_APPROVED created its prices.
 */
export const LIFETIME_OFFER_ON = true;

/** Server count of founding places (billing_founding_status); never computed in the browser. */
export interface FoundingStatus {
  ends: string;
  annual_sold: number;
  annual_cap: number;
  annual_open: boolean;
  lifetime_sold: number;
  lifetime_cap: number;
  lifetime_open: boolean;
  /** WCW-D89: the first this-many lifetime places sell at the early-bird price. */
  lifetime_early_cap?: number;
}

/**
 * Which founding offers the Pro page may show right now. Lifetime shows whenever
 * its places are open (WCW-D92, Plamen 2026-12-16: buyable any time, not only in
 * the trial's last days), once its terms are cleared.
 */
export function foundingOffers(
  f: FoundingStatus | null,
  o: { ladder?: boolean; lifetimeOn?: boolean } = {},
): { annual: boolean; lifetime: boolean } {
  const ladder = o.ladder ?? LADDER_ON;
  if (!ladder || !f) return { annual: false, lifetime: false };
  return {
    annual: f.annual_open === true,
    lifetime: (o.lifetimeOn ?? LIFETIME_OFFER_ON) && f.lifetime_open === true,
  };
}

/**
 * The plan a Pro page link asks for (`/app/pro?plan=lifetime`, WCW-D92): the
 * landing's lifetime ticket deep-links here. Anything else is ignored.
 */
export function linkedPlan(search: string): "monthly" | "annual" | "lifetime" | null {
  const v = new URLSearchParams(search).get("plan");
  return v === "monthly" || v === "annual" || v === "lifetime" ? v : null;
}

/**
 * The space's offer moment from its trial: "trial-ending" in the trial's last
 * two days ("Keep Pro" on the days-left line opens the Pro page for it).
 */
export function trialOfferMoment(state: ProExperimentState | null | undefined, now: number): "trial-ending" | "cap" | null {
  const t = trialPhase(state?.trial ?? null, now);
  const trialDaysLeft = t.phase === "active" || t.phase === "ending" ? t.daysLeft : null;
  return offerMoment({ trialDaysLeft, hitFreeCap: false, firstSession: false });
}

/**
 * Founding prices for one currency, for the Pro page cards. The lifetime price
 * follows the server's count (WCW-D89): early-bird for the first 100 places.
 * Checkout picks the same step on the server, so the two agree.
 */
export function foundingPrices(c: BillingCurrency, lang?: Lang, lifetimeSold = 0): { annual: string; lifetime: string; lifetimeEarly: boolean; lifetimeLeftAtPrice: number } {
  const p = LADDER_PRICES[c];
  const l = lifetimePrice(c, lifetimeSold);
  return { annual: money(c, p.foundingAnnual, lang), lifetime: money(c, l.amount, lang), lifetimeEarly: l.step === "early", lifetimeLeftAtPrice: l.leftAtThisPrice };
}

/**
 * The buyer's explicit request to start Pro at once, shown next to the pay
 * button (EU consumer law: CRD art. 7(3)/8(8); /terms "Right of withdrawal",
 * approved by Plamen 2026-12-16). Without it a withdrawal would mean a full
 * refund. Lifetime follows its own refund rule on /terms (T-061).
 */
export function withdrawalRequestLine(plan: CheckoutPlan): string {
  return plan === "lifetime"
    ? tr("By paying, you ask us to start Pro right away. Within 14 days, if you haven’t used the Pro features yet, we refund it in full.")
    : tr("By paying, you ask us to start Pro right away. If you withdraw within 14 days, you pay only for the days you had it.");
}

export interface BillingEnv {
  enabled: boolean;
  supabaseUrl: string;
  anonKey: string;
}

/**
 * Uses the same public cloud settings as sign-in and sync
 * (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), so a
 * release that has accounts only needs NEXT_PUBLIC_BILLING_ENABLED=true on top.
 */
export function billingEnv(): BillingEnv {
  // Static property access is required for Next.js to inline NEXT_PUBLIC_ values.
  const cfg = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return { enabled: process.env.NEXT_PUBLIC_BILLING_ENABLED === "true" && !!cfg, supabaseUrl: cfg?.url ?? "", anonKey: cfg?.key ?? "" };
}

/** The founding places went, or the date passed, while the page was open: it must count again. */
export const FOUNDING_CLOSED = "founding_closed";
export const priceChanged = () => tr("The price has just changed. Look at it once more before you pay.");

export class BillingRequestError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/**
 * What the person reads when a billing call fails. A refusal the function chose
 * (4xx: not an owner, already Pro…) keeps its own words; a server fault (5xx, a
 * function that crashed or isn't set up, "Function exited due to an error")
 * never shows its raw text: nothing was charged, so say that. Exported for tests.
 */
export function billingFailure(status: number, message: string | undefined, code?: string): string {
  if (code === FOUNDING_CLOSED) return priceChanged();
  if (status >= 500 || !message) return tr("Payment isn’t available right now. Nothing was charged. Please try again later.");
  return message;
}

async function call(env: BillingEnv, accessToken: string, path: string, body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${env.supabaseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}`, apikey: env.anonKey },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new BillingRequestError(0, tr("Couldn’t reach payments. Check your connection and try again."));
  }
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) throw new BillingRequestError(res.status, billingFailure(res.status, data.message, data.error), data.error);
  return data;
}

/** Only https URLs on Stripe's own domains are followed. */
export function isStripeHostedUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "checkout.stripe.com" || u.hostname === "billing.stripe.com");
  } catch {
    return false;
  }
}

/** Returns the Stripe Checkout URL for this space; the caller redirects to it. */
export async function createCheckout(env: BillingEnv, accessToken: string, spaceId: string, plan: CheckoutPlan, currency: BillingCurrency): Promise<string> {
  const r = (await call(env, accessToken, "/functions/v1/billing-checkout", { space_id: spaceId, plan, currency })) as { url?: string };
  if (!isStripeHostedUrl(r.url)) throw new BillingRequestError(502, tr("Checkout could not be opened. Please try again."));
  return r.url;
}

/**
 * In-page payment (WCW-130): the Stripe Payment Element on our own page instead of
 * the hosted Checkout redirect. Off unless NEXT_PUBLIC_STRIPE_ELEMENTS=true and a
 * publishable key (pk_live_ or pk_test_, safe to publish) are set at build time.
 */
export function stripeElementsKey(): string | null {
  // Static property access is required for Next.js to inline NEXT_PUBLIC_ values.
  return elementsKeyFrom(process.env.NEXT_PUBLIC_STRIPE_ELEMENTS, process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);
}

export function elementsKeyFrom(flag: string | undefined, key: string | undefined): string | null {
  if (flag !== "true") return null;
  const k = (key ?? "").trim();
  return /^pk_(live|test)_[A-Za-z0-9]+$/.test(k) ? k : null;
}

export function isCheckoutClientSecret(v: unknown): v is string {
  return typeof v === "string" && /^cs_(live|test)_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/.test(v);
}

/** Returns the client secret of an in-page Checkout Session for this space. */
export async function createElementsCheckout(env: BillingEnv, accessToken: string, spaceId: string, plan: CheckoutPlan, currency: BillingCurrency): Promise<string> {
  const r = (await call(env, accessToken, "/functions/v1/billing-checkout", { space_id: spaceId, plan, currency, ui: "elements" })) as { client_secret?: string };
  if (!isCheckoutClientSecret(r.client_secret)) throw new BillingRequestError(502, tr("Checkout could not be opened. Please try again."));
  return r.client_secret;
}

/**
 * Returns the Stripe Customer Portal URL for the signed-in sponsor.
 * @param flow "payment_method_update" opens Stripe's card form directly (Update card, WCW-D117).
 */
export async function createPortal(env: BillingEnv, accessToken: string, flow?: "payment_method_update"): Promise<string> {
  const r = (await call(env, accessToken, "/functions/v1/billing-portal", flow ? { flow } : undefined)) as { url?: string };
  if (!isStripeHostedUrl(r.url)) throw new BillingRequestError(502, tr("Billing could not be opened. Please try again."));
  return r.url;
}

export interface SpaceBillingStatus {
  space_id: string;
  pro: boolean;
  /** A one-time lifetime pass covers this space (WCW-121). Older servers leave it out. */
  lifetime?: boolean;
  member_cap: number;
  seats_used: number;
  is_sponsor: boolean;
  /** What every member sees about this space's Pro (WCW-163). Older servers leave it out. */
  line?: ProLine | null;
  subscription: null | {
    status: string;
    interval: "month" | "year";
    currency: BillingCurrency;
    unit_amount_minor: number;
    cancel_at_period_end: boolean;
    current_period_end: string | null;
    past_due_since: string | null;
    revoked: boolean;
  };
}

/** Server-computed status (members see Pro on/off; only the sponsor sees billing details). */
export async function getSpaceBilling(env: BillingEnv, accessToken: string, spaceId: string): Promise<SpaceBillingStatus> {
  return (await call(env, accessToken, "/rest/v1/rpc/space_billing_status", { p_space: spaceId })) as SpaceBillingStatus;
}

/** Founding places left, counted on the server. Readable signed out. */
export async function getFoundingStatus(env: BillingEnv): Promise<FoundingStatus> {
  // Publishable keys are not JWTs: send only apikey, so the call runs as anon.
  const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/billing_founding_status`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: env.anonKey },
    body: "{}",
  });
  if (!res.ok) throw new BillingRequestError(res.status, tr("Billing is temporarily unavailable. Please try again."));
  return (await res.json()) as FoundingStatus;
}

/** What the sponsor actually pays (old, ladder or founding price), from the server's amount. */
function amountLabel(c: BillingCurrency, minor: number | undefined): string | null {
  if (!Number.isFinite(minor) || !minor || minor <= 0) return null;
  return money(c, c === "CZK" ? Math.round(minor / 100) : minor / 100);
}

/** One plain sentence for the sponsor about renewal or a problem. */
export function renewalSentence(s: SpaceBillingStatus["subscription"], locale = "en-GB"): string | null {
  if (!s) return null;
  const date = s.current_period_end ? new Date(s.current_period_end).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : null;
  const price = amountLabel(s.currency, s.unit_amount_minor) ?? money(s.currency, D34_PRICES[s.currency][s.interval === "year" ? "annual" : "monthly"]);
  if (s.status === "past_due") return tr("Your last payment failed. Update your card in Manage billing within 14 days to keep Pro.");
  if (s.cancel_at_period_end) return date ? tr("Pro ends on {date}. You will not be charged again.", { date }) : tr("Pro ends at the end of this period.");
  if (s.status === "active" && date) return tr("Renews on {date} for {price}. Cancel any time before then.", { date, price });
  return null;
}

/**
 * The payer's failed renewals (WCW-D117), from the server's billing status.
 * Only the payer gets `subscription`, so a member who doesn't pay gets none.
 */
export function paymentProblems(rows: { id: string; name: string }[], status: Map<string, SpaceBillingStatus>): PaymentProblem[] {
  return rows.flatMap((r) => {
    const sub = status.get(r.id)?.subscription;
    return sub && sub.status === "past_due" && !sub.revoked
      ? [{ spaceId: r.id, spaceName: r.name, pastDueSince: sub.past_due_since ?? new Date().toISOString() }]
      : [];
  });
}

/**
 * The banner for one failed renewal: before the grace ends Pro is still on and
 * the date says until when; after it, Pro is off until the card goes through.
 */
export function paymentProblemCopy(p: PaymentProblem, now: number, fmtDate: (ms: number) => string): { title: string; description: string; ended: boolean } {
  const ends = pastDueGraceEnds(Date.parse(p.pastDueSince));
  if (Number.isFinite(ends) && now < ends) {
    return {
      ended: false,
      title: tr("Your payment for Pro in {space} didn’t go through", { space: p.spaceName }),
      description: tr("Update your card by {date} to keep Pro. Nothing else changes.", { date: fmtDate(ends) }),
    };
  }
  return {
    ended: true,
    title: tr("Pro in {space} is off because the payment didn’t go through", { space: p.spaceName }),
    description: tr("Update your card and Pro comes back. Everything in {space} stays.", { space: p.spaceName }),
  };
}

export interface SpaceRow {
  id: string;
  name: string;
  kind: string;
  archived: boolean;
  role: string;
}

/**
 * Spaces where this person pays for a running Pro subscription (WCW-D120 M2 b: one per
 * space, so there can be several). Sorted by name. No framework imports: tested.
 */
export function sponsoredSpaces(rows: SpaceRow[], status: Map<string, SpaceBillingStatus>): { id: string; name: string }[] {
  return rows
    .filter((r) => { const s = status.get(r.id); return !!s?.pro && s.is_sponsor; })
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => ({ id: r.id, name: r.name }));
}

/**
 * Which shared spaces the purchase form offers: owner/admin, not personal,
 * not archived, not already Pro. The server checks all of this again at
 * checkout; this only keeps the list honest. No framework imports: tested.
 */
export function upgradableSpaces(rows: SpaceRow[], status: Map<string, SpaceBillingStatus>): { id: string; name: string }[] {
  return rows
    .filter((r) => r.kind !== "personal" && !r.archived && (r.role === "owner" || r.role === "admin") && !status.get(r.id)?.pro)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => ({ id: r.id, name: r.name }));
}

/** Shared spaces on Free that somebody else runs: this person uses Pro there once it is on, but can't buy it (WCW-252). */
export function memberSpaces(rows: SpaceRow[], status: Map<string, SpaceBillingStatus>): { id: string; name: string }[] {
  return rows
    .filter((r) => r.kind !== "personal" && !r.archived && r.role !== "owner" && r.role !== "admin" && !status.get(r.id)?.pro)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => ({ id: r.id, name: r.name }));
}
