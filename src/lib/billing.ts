/**
 * Client side of WCW-010. The browser never decides who has Pro: it only asks
 * the Edge Functions for a Stripe-hosted page and reads status the server
 * computed. Off unless NEXT_PUBLIC_BILLING_ENABLED=true at build time, so the
 * free app can launch without billing.
 */

import { parseCloudConfig } from "./cloud/config";
import { PLAN_LIMITS } from "./domain/entitlements";
import { LADDER_ON, LADDER_PRICES, offerMoment, priceLabel, yearlySavingPct } from "./domain/priceLadder";
import { trialPhase, type ProExperimentState } from "./domain/proExperiment";
import { tr } from "./i18n";

export type Plan = "monthly" | "annual";
/** What Checkout can sell. The founding plans need the price ladder on server and client (WCW-121). */
export type CheckoutPlan = Plan | "foundingAnnual" | "lifetime";
export type BillingCurrency = "EUR" | "CZK";

/** Display copy of the approved prices. Stripe Checkout shows the authoritative amount before payment. */
export const PRO_PRICE_LABELS: Record<BillingCurrency, Record<Plan, string>> = {
  EUR: { monthly: "€4.99", annual: "€39.99" },
  CZK: { monthly: "99 Kč", annual: "799 Kč" },
};
export const PRO_MEMBER_CAP = PLAN_LIMITS.pro.membersPerSharedSpace;

/** What the Pro page shows for one currency: prices, the yearly price per month and the yearly saving. */
export interface ProPrices { monthly: string; annual: string; perMonth: string; savePct: number }

/** Yearly price spread over twelve months, rounded down so it never promises less than it costs. */
function perMonthLabel(c: BillingCurrency, annual: number): string {
  const m = annual / 12;
  return c === "EUR" ? `≈ €${(Math.floor(m * 100) / 100).toFixed(2)}` : `≈ ${Math.floor(m)} Kč`;
}

/**
 * Prices for the Pro page (T-061). With the price ladder switched on (WCW-D86,
 * `LADDER_ON` in domain/priceLadder.ts) they come from the ladder; until then
 * the approved D34 prices stay. Founding and lifetime offers are not part of
 * this: they need the server's count of places left.
 */
export function proPrices(c: BillingCurrency, ladder = LADDER_ON): ProPrices {
  if (!ladder) return { ...PRO_PRICE_LABELS[c], perMonth: c === "EUR" ? "≈ €3.33" : "≈ 67 Kč", savePct: 33 };
  return { monthly: priceLabel(c, "monthly"), annual: priceLabel(c, "annual"), perMonth: perMonthLabel(c, LADDER_PRICES[c].annual), savePct: yearlySavingPct(c) };
}

/**
 * The lifetime pass is shown only after Plamen's legal OK on its terms
 * (brain T-061). Off even when the ladder is on.
 */
export const LIFETIME_OFFER_ON = false;

/** Server count of founding places (billing_founding_status); never computed in the browser. */
export interface FoundingStatus {
  ends: string;
  annual_sold: number;
  annual_cap: number;
  annual_open: boolean;
  lifetime_sold: number;
  lifetime_cap: number;
  lifetime_open: boolean;
}

/** Which founding offers the Pro page may show right now. Lifetime only on the trial-ending sheet. */
export function foundingOffers(
  f: FoundingStatus | null,
  o: { ladder?: boolean; lifetimeOn?: boolean; moment?: "trial-ending" | "cap" | null } = {},
): { annual: boolean; lifetime: boolean } {
  const ladder = o.ladder ?? LADDER_ON;
  if (!ladder || !f) return { annual: false, lifetime: false };
  return {
    annual: f.annual_open === true,
    lifetime: (o.lifetimeOn ?? LIFETIME_OFFER_ON) && o.moment === "trial-ending" && f.lifetime_open === true,
  };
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

/** Founding prices for one currency, for the Pro page cards. */
export function foundingPrices(c: BillingCurrency): { annual: string; perMonth: string; lifetime: string } {
  return { annual: priceLabel(c, "foundingAnnual"), perMonth: perMonthLabel(c, LADDER_PRICES[c].foundingAnnual), lifetime: priceLabel(c, "foundingLifetime") };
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

export class BillingRequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call(env: BillingEnv, accessToken: string, path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${env.supabaseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}`, apikey: env.anonKey },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as { message?: string };
  if (!res.ok) throw new BillingRequestError(res.status, data.message ?? tr("Billing is temporarily unavailable. Please try again."));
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

/** Returns the Stripe Customer Portal URL for the signed-in sponsor. */
export async function createPortal(env: BillingEnv, accessToken: string): Promise<string> {
  const r = (await call(env, accessToken, "/functions/v1/billing-portal")) as { url?: string };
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
  const n = minor / 100;
  if (c === "EUR") return `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
  return `${Math.round(n).toLocaleString("cs-CZ").replace(/ /g, " ")} Kč`;
}

/** One plain sentence for the sponsor about renewal or a problem. */
export function renewalSentence(s: SpaceBillingStatus["subscription"], locale = "en-GB"): string | null {
  if (!s) return null;
  const date = s.current_period_end ? new Date(s.current_period_end).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : null;
  const price = amountLabel(s.currency, s.unit_amount_minor) ?? PRO_PRICE_LABELS[s.currency]?.[s.interval === "year" ? "annual" : "monthly"];
  if (s.status === "past_due") return tr("Your last payment failed. Update your card in Manage billing within 7 days to keep Pro.");
  if (s.cancel_at_period_end) return date ? tr("Pro ends on {date}. You will not be charged again.", { date }) : tr("Pro ends at the end of this period.");
  if (s.status === "active" && date) return tr("Renews on {date} for {price}. Cancel any time before then.", { date, price });
  return null;
}

export interface SpaceRow {
  id: string;
  name: string;
  kind: string;
  archived: boolean;
  role: string;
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
