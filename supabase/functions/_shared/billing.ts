/**
 * WeCanWhen billing core (WCW-010): Stripe hosted Checkout, Billing, Customer Portal.
 *
 * Runtime-neutral: no Deno, Node or SDK imports. The Edge Functions wire real
 * Stripe + Supabase clients in `deps.ts`; tests wire a local Postgres and a fake
 * Stripe API. Both run exactly these request handlers.
 *
 * Rules (PRODUCT-CONTRACT):
 *  - The browser only names a space, a plan and a currency. The server checks
 *    the caller's role in that space and maps the plan to an allowlisted price.
 *  - Pro is granted only from verified webhooks, and every webhook re-reads the
 *    subscription from the Stripe API, so duplicate, late or out-of-order events
 *    converge on Stripe's current state.
 *  - A full refund ends Pro immediately and stops future renewals, only for
 *    what that payment paid for: one customer can pay for several spaces.
 *    It changes nothing while another payment covers the same day: a charge
 *    taken twice is given back in full (/terms#refunds, WCW-273).
 */

/* ------------------------------------------------------------------ catalogue */

/**
 * Recurring Pro prices. The first four are the launch prices (D34); with the
 * price ladder (WCW-D86, T-061) the yearly €39.99 / 799 Kč becomes the founding
 * yearly price and the _v2 keys are the ladder's monthly and yearly list prices.
 */
export const PRO_PRICES = {
  wcw_pro_monthly_eur: { plan: "monthly", interval: "month", currency: "EUR", amountMinor: 499 },
  wcw_pro_annual_eur: { plan: "annual", interval: "year", currency: "EUR", amountMinor: 3999 },
  wcw_pro_monthly_czk: { plan: "monthly", interval: "month", currency: "CZK", amountMinor: 9900 },
  wcw_pro_annual_czk: { plan: "annual", interval: "year", currency: "CZK", amountMinor: 79900 },
  wcw_pro_monthly_v2_eur: { plan: "monthly", interval: "month", currency: "EUR", amountMinor: 699 },
  wcw_pro_annual_v2_eur: { plan: "annual", interval: "year", currency: "EUR", amountMinor: 5999 },
  wcw_pro_monthly_v2_czk: { plan: "monthly", interval: "month", currency: "CZK", amountMinor: 13900 },
  wcw_pro_annual_v2_czk: { plan: "annual", interval: "year", currency: "CZK", amountMinor: 119000 },
  // US dollars (WCW-D89): ladder only, at the euro numbers.
  wcw_pro_monthly_v2_usd: { plan: "monthly", interval: "month", currency: "USD", amountMinor: 699 },
  wcw_pro_annual_v2_usd: { plan: "annual", interval: "year", currency: "USD", amountMinor: 5999 },
  wcw_pro_annual_usd: { plan: "annual", interval: "year", currency: "USD", amountMinor: 3999 },
} as const;
/**
 * One-time founding lifetime (WCW-D86): Pro for one space with no end date.
 * WCW-D89: the first LIFETIME_EARLY_CAP places sell at the early-bird price.
 */
export const LIFETIME_PRICES = {
  wcw_pro_lifetime_eur: { plan: "lifetime", currency: "EUR", amountMinor: 14900 },
  wcw_pro_lifetime_czk: { plan: "lifetime", currency: "CZK", amountMinor: 299000 },
  wcw_pro_lifetime_usd: { plan: "lifetime", currency: "USD", amountMinor: 14900 },
  wcw_pro_lifetime_early_eur: { plan: "lifetime", currency: "EUR", amountMinor: 9900 },
  wcw_pro_lifetime_early_czk: { plan: "lifetime", currency: "CZK", amountMinor: 199000 },
  wcw_pro_lifetime_early_usd: { plan: "lifetime", currency: "USD", amountMinor: 9900 },
} as const;
/**
 * Gift Pro (WCW-165, WCW-D100): a founding year of Pro paid once, at the
 * founding yearly numbers. A lifetime gift reuses LIFETIME_PRICES (early-bird
 * or full, by the server's count) and takes a lifetime place.
 */
export const GIFT_PRICES = {
  wcw_gift_year_eur: { gift: "year", currency: "EUR", amountMinor: 3999 },
  wcw_gift_year_czk: { gift: "year", currency: "CZK", amountMinor: 79900 },
  wcw_gift_year_usd: { gift: "year", currency: "USD", amountMinor: 3999 },
} as const;
export type GiftLookupKey = keyof typeof GIFT_PRICES;
export type GiftKind = "year" | "lifetime";
/** Mirrors FOUNDING_LIFETIME_EARLY_CAP in src/lib/domain/priceLadder.ts. */
export const LIFETIME_EARLY_CAP = 100;
export type ProLookupKey = keyof typeof PRO_PRICES;
export type LifetimeLookupKey = keyof typeof LIFETIME_PRICES;
export type Plan = "monthly" | "annual" | "foundingAnnual" | "lifetime";
export type BillingCurrency = "EUR" | "CZK" | "USD";

/**
 * The plan the browser named, mapped to an allowlisted price. Without the
 * ladder only monthly and annual exist, at the launch prices, in EUR or CZK.
 * With it, annual is the list price, foundingAnnual the old yearly price and
 * lifetime one-time: the early-bird price while fewer than LIFETIME_EARLY_CAP
 * places are sold (the server's count, never the browser's), then the full one.
 */
export function lookupKeyFor(plan: Plan, currency: BillingCurrency, ladder = false, lifetimeSold = 0): ProLookupKey | LifetimeLookupKey {
  const c = currency.toLowerCase() as "eur" | "czk" | "usd";
  if (!ladder) {
    if (c !== "usd" && (plan === "monthly" || plan === "annual")) return `wcw_pro_${plan}_${c}`;
    throw new BillingError(400, "This plan is not on sale", "bad_request");
  }
  switch (plan) {
    case "monthly": return `wcw_pro_monthly_v2_${c}`;
    case "annual": return `wcw_pro_annual_v2_${c}`;
    case "foundingAnnual": return `wcw_pro_annual_${c}`;
    case "lifetime": return lifetimeSold < LIFETIME_EARLY_CAP ? `wcw_pro_lifetime_early_${c}` : `wcw_pro_lifetime_${c}`;
  }
}

const isProLookupKey = (k: unknown): k is ProLookupKey => typeof k === "string" && k in PRO_PRICES;
const isLifetimeLookupKey = (k: unknown): k is LifetimeLookupKey => typeof k === "string" && k in LIFETIME_PRICES;
const isGiftLookupKey = (k: unknown): k is GiftLookupKey => typeof k === "string" && k in GIFT_PRICES;

/** The price a gift sells at. Lifetime follows the same early-bird count as a lifetime pass. */
export function giftLookupKeyFor(kind: GiftKind, currency: BillingCurrency, lifetimeSold = 0): GiftLookupKey | LifetimeLookupKey {
  const c = currency.toLowerCase() as "eur" | "czk" | "usd";
  return kind === "year" ? `wcw_gift_year_${c}` : lifetimeSold < LIFETIME_EARLY_CAP ? `wcw_pro_lifetime_early_${c}` : `wcw_pro_lifetime_${c}`;
}

/* ------------------------------------------------------------------ Stripe shapes (subset) */

export interface StripePriceLike {
  id: string;
  lookup_key: string | null;
  currency: string;
  unit_amount: number | null;
  recurring: { interval: string } | null;
}
export interface StripeSubscriptionLike {
  id: string;
  customer: string | { id: string };
  status: string;
  cancel_at_period_end: boolean;
  /** The date it ends on. Under flexible billing, Stripe's default for new subscriptions, a cancel in the portal sets only this. */
  cancel_at: number | null;
  ended_at: number | null;
  trial_end: number | null;
  created: number;
  metadata: Record<string, string>;
  /** What the customer reads next to it in Stripe's portal. */
  description?: string | null;
  items: { data: Array<{ current_period_end: number; price: StripePriceLike }> };
}
/** A Checkout Session; the line items only when they were asked for. */
export interface StripeCheckoutSessionLike {
  id: string;
  mode: string;
  /** open, complete or expired */
  status: string | null;
  /** The space it pays for. A gift has no space yet and carries its buyer. */
  client_reference_id: string | null;
  payment_status: string;
  customer: string | { id: string } | null;
  /** Read by its id, a session comes with its payment: the latest charge says whether all of it was given back. */
  payment_intent: string | { id: string; latest_charge?: string | { refunded: boolean } | null } | null;
  created: number;
  metadata: Record<string, string> | null;
  line_items?: { data: Array<{ price: StripePriceLike | null }> } | null;
}
/** What an invoice pays for. Only its lines say which time: its own period_start and period_end are another window (Stripe's docs). */
export interface StripeInvoiceLike {
  lines: { data: Array<{ amount: number; period: { start: number; end: number } }> };
}
/** A payment on an invoice, with its charge expanded. Every Checkout payment has a payment intent; one made outside Stripe has none. */
export interface StripeInvoicePaymentLike {
  amount_paid: number | null;
  status_transitions: { paid_at: number | null };
  payment: { payment_intent?: { id: string; latest_charge: { refunded: boolean } | null } };
}
export interface StripeEventLike {
  id: string;
  type: string;
  created: number;
  livemode?: boolean;
  data: { object: Record<string, unknown> };
}

/* ------------------------------------------------------------------ dependencies */

export interface BillingStore {
  beginEvent(id: string, type: string, createdIso: string): Promise<"process" | "duplicate">;
  finishEvent(id: string, outcome: string, error?: string): Promise<void>;
  applySubscription(snapshot: SubscriptionSnapshot): Promise<string>;
  /** Returns the subscription's id, or null if we don't know it (then nothing changed). */
  revokeSubscriptionForRefund(subscriptionId: string, reason: string): Promise<string | null>;
  applyLifetime(pass: LifetimeSnapshot): Promise<string>;
  /** Returns the pass's session id, or null if that payment was not a lifetime pass. */
  revokeLifetimeForRefund(paymentIntentId: string, reason: string): Promise<string | null>;
  /** Stores a paid gift and makes its code. 'applied' | 'duplicate' | 'rejected:…'. */
  applyGift(gift: GiftSnapshot): Promise<string>;
  /** Returns the gift's session id, or null if that payment was not a gift. */
  revokeGiftForRefund(paymentIntentId: string, reason: string): Promise<string | null>;
  foundingStatus(): Promise<FoundingStatus>;
  getCustomer(userId: string): Promise<string | null>;
  linkCustomer(userId: string, customerId: string): Promise<string>;
}

/** Database calls made AS the signed-in caller (their JWT), so auth.uid() is them. */
export interface UserScope {
  userId: string;
  /** Gift Pro: anyone signed in may buy; returns their user id as the database sees it. */
  giftEligibility(): Promise<{ user_id: string }>;
  checkoutEligibility(spaceId: string): Promise<{ user_id: string; space_id: string; space_name: string }>;
}

export interface FoundingStatus { annual_open: boolean; lifetime_open: boolean; annual_sold: number; lifetime_sold: number; lifetime_early_cap?: number }

export interface CheckoutSessionParams {
  /** subscription for recurring prices, payment for the one-time lifetime price. */
  mode: "subscription" | "payment";
  customer: string;
  priceId: string;
  spaceId: string;
  sponsorId: string;
  successUrl: string;
  cancelUrl: string;
  expiresAt: number;
  /** Subscriptions only: what the customer reads in Stripe's portal. Never the space's name or kind. */
  description?: string;
  /** "elements": an in-page Payment Element session (WCW-130); Stripe returns a client secret, not a URL. */
  ui?: CheckoutUi;
  /** Elements only: where Stripe sends the buyer after paying or after a redirect-based method. */
  returnUrl?: string;
}

export type CheckoutUi = "hosted" | "elements";

/** Where the Customer Portal opens: its home page, or straight on the card form. */
export type PortalFlow = "payment_method_update";

/** The optional portal body: {"flow": "payment_method_update"} or nothing. Anything else is the home page. */
export function parsePortalFlow(body: unknown): PortalFlow | undefined {
  return body && typeof body === "object" && (body as { flow?: unknown }).flow === "payment_method_update" ? "payment_method_update" : undefined;
}

/** A one-time Checkout for a gift: no space yet, the buyer and the kind ride in metadata. */
export interface GiftCheckoutParams {
  customer: string;
  priceId: string;
  buyerId: string;
  kind: GiftKind;
  successUrl: string;
  cancelUrl: string;
  expiresAt: number;
}

export interface StripeGateway {
  retrieveSubscription(id: string): Promise<StripeSubscriptionLike>;
  /** The customer's subscriptions that haven't ended. */
  subscriptionsOf(customerId: string): Promise<StripeSubscriptionLike[]>;
  /** Every subscription bought for a space, whoever pays. Stripe's search can run a minute behind. */
  subscriptionsForSpace(spaceId: string): Promise<StripeSubscriptionLike[]>;
  cancelSubscriptionNow(id: string): Promise<void>;
  /** The invoices a payment paid. Stripe's charges and payments don't name their invoice any more (API 2025-03-31). */
  invoicesPaidBy(paymentIntentId: string): Promise<Record<string, unknown>[]>;
  /** The payments on this subscription's paid invoices, only of the invoices `wanted` picks, each with its charge. */
  paymentsOf(subscriptionId: string, wanted: (invoice: StripeInvoiceLike) => boolean): Promise<StripeInvoicePaymentLike[]>;
  retrieveCheckoutSession(id: string): Promise<StripeCheckoutSessionLike>;
  /** The customer's newest Checkout Sessions, each in the state it is in now. */
  checkoutSessionsOf(customerId: string): Promise<StripeCheckoutSessionLike[]>;
  /** Closes an open one: nobody can pay it any more. */
  expireCheckoutSession(id: string): Promise<void>;
  priceIdForLookupKey(key: ProLookupKey | LifetimeLookupKey | GiftLookupKey): Promise<string | null>;
  createCustomer(userId: string, idempotencyKey: string): Promise<string>;
  createCheckoutSession(p: CheckoutSessionParams, idempotencyKey: string): Promise<{ id: string; url?: string; clientSecret?: string }>;
  /** flow "payment_method_update" opens Stripe's card page directly (WCW-D117 Update card). */
  createPortalSession(customerId: string, returnUrl: string, flow?: PortalFlow): Promise<{ url: string }>;
  createGiftCheckoutSession(p: GiftCheckoutParams, idempotencyKey: string): Promise<{ url: string }>;
}

export interface BillingConfig {
  /** e.g. https://wecanwhen.app — success/cancel/return URLs are built from this, never from the request. */
  appOrigin: string;
  /** Extra origins allowed to call checkout/portal (local dev). */
  allowedOrigins?: string[];
  /** Refuse live-mode events unless the founder has switched billing to live. */
  liveMode: boolean;
  /** Price ladder (WCW-D86) on sale: WCW_PRICE_LADDER=on. Off: launch prices only. */
  ladder?: boolean;
  /** Gift Pro on sale (WCW-165): WCW_GIFTS=on, only after the founder's OK. */
  gifts?: boolean;
}

export class BillingError extends Error {
  constructor(public status: number, message: string, public code = "billing_error") {
    super(message);
  }
}

/** Database errors carry Postgres SQLSTATE codes; map ours to HTTP. */
export function fromDbError(e: { code?: string; message?: string }): BillingError {
  const msg = e.message ?? "Request failed";
  switch (e.code) {
    case "28000": return new BillingError(401, "Sign in first", "unauthenticated");
    case "42501": return new BillingError(403, msg, "forbidden");
    case "P0001": return new BillingError(409, msg, "not_eligible");
    default: return new BillingError(500, "Billing is temporarily unavailable", "internal");
  }
}

/* ------------------------------------------------------------------ subscription → snapshot */

export interface SubscriptionSnapshot {
  id: string;
  customer_id: string;
  space_id: string | null;
  sponsor_id: string | null;
  price_lookup_key: ProLookupKey;
  interval: string;
  currency: string;
  unit_amount_minor: number;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  trial_end: string | null;
  ended_at: string | null;
  created_at: string;
  synced_at: string;
}

const iso = (sec: number | null | undefined) => (sec == null ? null : new Date(sec * 1000).toISOString());

/** null = not a WeCanWhen Pro subscription (ignored, never grants anything). */
export function snapshotFromSubscription(sub: StripeSubscriptionLike, syncedAt: Date): SubscriptionSnapshot | null {
  if (sub.items.data.length !== 1) return null;
  const item = sub.items.data[0];
  const key = item.price.lookup_key;
  if (!isProLookupKey(key) || !item.price.recurring || item.price.unit_amount == null) return null;
  // Ends within the period that is paid for. A later date still renews first.
  const endsAt = sub.cancel_at != null && sub.cancel_at <= item.current_period_end ? sub.cancel_at : null;
  return {
    id: sub.id,
    customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    space_id: sub.metadata?.wcw_space_id ?? null,
    sponsor_id: sub.metadata?.wcw_sponsor_id ?? null,
    price_lookup_key: key,
    interval: item.price.recurring.interval,
    currency: item.price.currency.toUpperCase(),
    unit_amount_minor: item.price.unit_amount,
    status: sub.status,
    cancel_at_period_end: sub.cancel_at_period_end || endsAt !== null,
    current_period_end: iso(endsAt ?? item.current_period_end),
    trial_end: iso(sub.trial_end),
    ended_at: iso(sub.ended_at),
    created_at: iso(sub.created)!,
    synced_at: syncedAt.toISOString(),
  };
}

/* ------------------------------------------------------------------ webhook processing */

export interface WebhookDeps {
  store: BillingStore;
  stripe: StripeGateway;
  config: BillingConfig;
  now?: () => Date;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A subscription the customer still has: it hasn't ended, and its first payment went through. */
const isRunning = (s: StripeSubscriptionLike) => !["canceled", "incomplete_expired", "incomplete"].includes(s.status);

/**
 * Two people can still pay for one space at the same time: a checkout only closes
 * the same payer's other ones. Nothing is refunded by itself, a person does that (WCW-272).
 */
async function logSecondPlan(spaceId: string, newId: string, d: WebhookDeps): Promise<void> {
  try {
    const others = (await d.stripe.subscriptionsForSpace(spaceId)).filter((s) => s.id !== newId && isRunning(s));
    if (others.length) console.error(`space ${spaceId} is paid for twice: ${newId} started while ${others.map((s) => s.id).join(", ")} runs. Refund and cancel one of them in Stripe.`);
  } catch (e) {
    console.error(`space ${spaceId}: could not check whether ${newId} is its second plan: ${messageOf(e)}`);
  }
}

async function reconcile(subId: string, d: WebhookDeps, justBought = false): Promise<string> {
  const syncedAt = (d.now ?? (() => new Date()))(); // taken BEFORE the read: older reads lose
  const sub = await d.stripe.retrieveSubscription(subId);
  const snap = snapshotFromSubscription(sub, syncedAt);
  if (!snap) return "ignored:not_pro_price";
  const outcome = await d.store.applySubscription(snap);
  if (justBought && outcome === "applied" && snap.space_id && isRunning(sub)) await logSecondPlan(snap.space_id, sub.id, d);
  return outcome;
}

/* ------------------------------------------------------------------ lifetime (one-time) */

export interface LifetimeSnapshot {
  session_id: string;
  payment_intent_id: string;
  customer_id: string;
  space_id: string | null;
  sponsor_id: string | null;
  price_lookup_key: LifetimeLookupKey;
  currency: string;
  amount_minor: number;
  paid_at: string;
}

const idOf = (v: string | { id: string } | null | undefined) => (v == null ? null : typeof v === "string" ? v : v.id);

/** null = not a paid WeCanWhen lifetime purchase (ignored, never grants anything). */
export function snapshotFromLifetimeSession(s: StripeCheckoutSessionLike): LifetimeSnapshot | null {
  if (s.mode !== "payment" || s.payment_status !== "paid") return null;
  const items = s.line_items?.data ?? [];
  if (items.length !== 1 || !items[0].price) return null;
  const price = items[0].price;
  const key = price.lookup_key;
  if (!isLifetimeLookupKey(key) || price.recurring || price.unit_amount == null) return null;
  const pi = idOf(s.payment_intent);
  const customer = idOf(s.customer);
  if (!pi || !customer) return null;
  return {
    session_id: s.id,
    payment_intent_id: pi,
    customer_id: customer,
    space_id: s.metadata?.wcw_space_id ?? null,
    sponsor_id: s.metadata?.wcw_sponsor_id ?? null,
    price_lookup_key: key,
    currency: price.currency.toUpperCase(),
    amount_minor: price.unit_amount,
    paid_at: iso(s.created)!,
  };
}

export interface GiftSnapshot {
  session_id: string;
  payment_intent_id: string;
  customer_id: string;
  buyer_id: string | null;
  kind: GiftKind;
  price_lookup_key: GiftLookupKey | LifetimeLookupKey;
  currency: string;
  amount_minor: number;
  paid_at: string;
}

/** null = not a paid WeCanWhen gift, or the kind and the price disagree (ignored, never grants anything). */
export function snapshotFromGiftSession(s: StripeCheckoutSessionLike): GiftSnapshot | null {
  if (s.mode !== "payment" || s.payment_status !== "paid") return null;
  const kind = s.metadata?.wcw_gift;
  if (kind !== "year" && kind !== "lifetime") return null;
  const items = s.line_items?.data ?? [];
  if (items.length !== 1 || !items[0].price) return null;
  const price = items[0].price;
  const key = price.lookup_key;
  if (price.recurring || price.unit_amount == null) return null;
  if (kind === "year" ? !isGiftLookupKey(key) : !isLifetimeLookupKey(key)) return null;
  const pi = idOf(s.payment_intent);
  const customer = idOf(s.customer);
  if (!pi || !customer) return null;
  return {
    session_id: s.id,
    payment_intent_id: pi,
    customer_id: customer,
    buyer_id: s.metadata?.wcw_buyer_id ?? null,
    kind,
    price_lookup_key: key as GiftLookupKey | LifetimeLookupKey,
    currency: price.currency.toUpperCase(),
    amount_minor: price.unit_amount,
    paid_at: iso(s.created)!,
  };
}

function refundedInFull(s: StripeCheckoutSessionLike): boolean {
  const charge = typeof s.payment_intent === "object" ? s.payment_intent?.latest_charge : null;
  return typeof charge === "object" && charge?.refunded === true;
}

async function reconcileLifetime(sessionId: string, d: WebhookDeps): Promise<string> {
  const session = await d.stripe.retrieveCheckoutSession(sessionId);
  if (session.mode === "payment" && session.payment_status !== "paid") return "ignored:unpaid";
  // The refund came first and found nothing to end: stored now, Pro would stay on for good (WCW-272).
  if (refundedInFull(session)) return "ignored:refunded";
  // A gift is told apart by what Stripe holds, never by the event body.
  if (session.metadata?.wcw_gift) {
    const gift = snapshotFromGiftSession(session);
    return gift ? d.store.applyGift(gift) : "ignored:not_gift_price";
  }
  const snap = snapshotFromLifetimeSession(session);
  if (!snap) return "ignored:not_pro_price";
  return d.store.applyLifetime(snap);
}

function subscriptionIdOfInvoice(inv: Record<string, unknown>): string | null {
  // API 2025-03+ moved it under parent.subscription_details; older versions had invoice.subscription
  const parent = inv.parent as { subscription_details?: { subscription?: string | { id: string } } } | null | undefined;
  const s = parent?.subscription_details?.subscription ?? (inv.subscription as string | { id: string } | null | undefined);
  return s == null ? null : typeof s === "string" ? s : s.id;
}

/** The subscription whose invoice this payment paid. null when there is none, or more than one: then it is not ours to guess. */
async function subscriptionPaidBy(paymentIntentId: string, d: WebhookDeps): Promise<string | null> {
  const ids = new Set((await d.stripe.invoicesPaidBy(paymentIntentId)).map(subscriptionIdOfInvoice).filter((id) => id !== null));
  return ids.size === 1 ? [...ids][0] : null;
}

/**
 * Does another payment of this subscription, one that isn't refunded, cover the moment of this refund (`at`)?
 * Only what was paid by then counts: a retry must not decide otherwise once Pro has ended here, or Stripe goes on charging for nothing.
 */
async function coveredByAnother(subId: string, refundedPi: string, at: number, d: WebhookDeps): Promise<boolean> {
  const payments = await d.stripe.paymentsOf(subId, (invoice) =>
    invoice.lines.data.some((l) => l.amount > 0 && l.period.start <= at && at <= l.period.end));
  return payments.some((p) => {
    const pi = p.payment.payment_intent;
    return !!p.amount_paid && (p.status_transitions.paid_at ?? 0) <= at && !!pi && pi.id !== refundedPi && pi.latest_charge?.refunded === false;
  });
}

/** Process one verified event. Returns the outcome stored with the event. Throws → caller answers 500 → Stripe retries. */
export async function processEvent(event: StripeEventLike, d: WebhookDeps): Promise<string> {
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      if (obj.mode === "payment") return reconcileLifetime(obj.id as string, d);
      if (obj.mode !== "subscription" || !obj.subscription) return "ignored:not_subscription";
      const id = typeof obj.subscription === "string" ? obj.subscription : (obj.subscription as { id: string }).id;
      return reconcile(id, d, true);
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return reconcile(obj.id as string, d);
    case "invoice.paid":
    case "invoice.payment_succeeded":
    case "invoice.payment_failed":
    case "invoice.payment_action_required": {
      const id = subscriptionIdOfInvoice(obj);
      return id ? reconcile(id, d) : "ignored:no_subscription";
    }
    case "charge.refunded": {
      // Only a FULL refund ends Pro. Partial refunds (goodwill) change nothing.
      if (obj.refunded !== true) return "ignored:partial_refund";
      // Matched by the payment itself, never by customer and date (WCW-265).
      const pi = idOf(obj.payment_intent as string | { id: string } | null | undefined);
      const reason = `refund:${obj.id as string}`;
      if (pi && (await d.store.revokeLifetimeForRefund(pi, reason))) return "revoked:lifetime";
      if (pi && (await d.store.revokeGiftForRefund(pi, reason))) return "revoked:gift";
      const subId = pi && (await subscriptionPaidBy(pi, d));
      // The refund can arrive before the purchase: store the subscription first, or the late purchase turns Pro on again.
      if (subId) await reconcile(subId, d);
      // A charge taken twice, or an older month: today is still paid for, so Pro and the subscription stay.
      if (pi && subId && (await coveredByAnother(subId, pi, event.created, d))) return "ignored:period_still_paid";
      // No match: nothing changes, and a person looks at it (engineering/BILLING.md, Operations).
      if (!subId || !(await d.store.revokeSubscriptionForRefund(subId, reason))) return "rejected:refund_unmatched";
      const sub = await d.stripe.retrieveSubscription(subId);
      if (!["canceled", "incomplete_expired"].includes(sub.status)) await d.stripe.cancelSubscriptionNow(subId);
      await reconcile(subId, d);
      return "revoked";
    }
    case "charge.dispute.created":
    case "charge.dispute.funds_withdrawn": {
      // Some banks only ask a question first (an inquiry): no money has moved, so
      // nothing ends. If it becomes a chargeback after all, the money leaving tells us.
      if (event.type === "charge.dispute.created" && String(obj.status).startsWith("warning_")) return "ignored:inquiry";
      // A chargeback (WCW-D117, issue 353): the card issuer takes the money
      // back, so a one-time purchase ends like a full refund (/terms#gift: "a
      // cancelled gift ends like a refunded one"). Subscriptions are left alone
      // here: Stripe's own dispute handling and the founders decide those.
      const pi = idOf(obj.payment_intent as string | { id: string } | null | undefined);
      const reason = `dispute:${obj.id as string}`;
      if (pi && (await d.store.revokeLifetimeForRefund(pi, reason))) return "revoked:lifetime";
      if (pi && (await d.store.revokeGiftForRefund(pi, reason))) return "revoked:gift";
      return "ignored:not_one_time";
    }
    default:
      return "ignored:type";
  }
}

export async function handleWebhookEvent(event: StripeEventLike, d: WebhookDeps): Promise<{ status: number; outcome: string }> {
  if (event.livemode && !d.config.liveMode) return { status: 200, outcome: "ignored:livemode_disabled" };
  const created = new Date(event.created * 1000).toISOString();
  if ((await d.store.beginEvent(event.id, event.type, created)) === "duplicate") return { status: 200, outcome: "duplicate" };
  try {
    const outcome = await processEvent(event, d);
    await d.store.finishEvent(event.id, outcome);
    // For a person to look at (engineering/BILLING.md, Operations).
    if (outcome.startsWith("rejected:") || outcome === "ignored:period_still_paid") console.error(`stripe event ${event.id} needs a look: ${outcome}`);
    return { status: 200, outcome };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`stripe event ${event.id} failed, Stripe sends it again: ${message}`);
    await d.store.finishEvent(event.id, "error", message.slice(0, 500)).catch(() => {});
    return { status: 500, outcome: "error" };
  }
}

/* ------------------------------------------------------------------ HTTP handlers */

const json = (status: number, body: unknown, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function cors(req: Request, config: BillingConfig): Record<string, string> {
  const origin = req.headers.get("origin");
  const ok = origin && (origin === config.appOrigin || config.allowedOrigins?.includes(origin));
  return ok
    ? {
        "access-control-allow-origin": origin!,
        "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
        "access-control-allow-methods": "POST, OPTIONS",
        vary: "Origin",
      }
    : { vary: "Origin" };
}

function bearer(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  if (!m) throw new BillingError(401, "Sign in first", "unauthenticated");
  return m[1];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseCheckoutBody(body: unknown): { spaceId: string; plan: Plan; currency: BillingCurrency; ui: CheckoutUi } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.space_id !== "string" || !UUID.test(b.space_id)) throw new BillingError(400, "Choose a space", "bad_request");
  if (b.plan !== "monthly" && b.plan !== "annual" && b.plan !== "foundingAnnual" && b.plan !== "lifetime") {
    throw new BillingError(400, "Choose monthly or annual", "bad_request");
  }
  if (b.currency !== "EUR" && b.currency !== "CZK" && b.currency !== "USD") throw new BillingError(400, "Choose EUR, CZK or USD", "bad_request");
  if (b.ui !== undefined && b.ui !== "hosted" && b.ui !== "elements") throw new BillingError(400, "Unknown checkout type", "bad_request");
  return { spaceId: b.space_id.toLowerCase(), plan: b.plan, currency: b.currency, ui: b.ui === "elements" ? "elements" : "hosted" };
}

export interface UserDeps {
  store: BillingStore;
  stripe: StripeGateway;
  config: BillingConfig;
  /** Verifies the access token with Supabase Auth; throws BillingError(401) if invalid. */
  userScope(accessToken: string): Promise<UserScope>;
  now?: () => Date;
}

async function withErrors(req: Request, config: BillingConfig, fn: () => Promise<Response>): Promise<Response> {
  const h = cors(req, config);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, h);
  try {
    const res = await fn();
    for (const [k, v] of Object.entries(h)) res.headers.set(k, v);
    return res;
  } catch (e) {
    const err = e instanceof BillingError ? e : new BillingError(500, "Billing is temporarily unavailable", "internal");
    if (!(e instanceof BillingError)) console.error("billing error", e);
    return json(err.status, { error: err.code, message: err.message }, h);
  }
}

/**
 * Tells one payer's plans apart in Stripe's portal (WCW-272). Only a number:
 * a space's name or kind is private and never goes to Stripe.
 */
const planName = (n: number) => `WeCanWhen Pro, space ${n}`;

/** The next number that none of the payer's plans carries: after an earlier one ended, counting alone could repeat one. */
function nextPlanNumber(plans: StripeSubscriptionLike[]): number {
  let n = plans.length + 1;
  while (plans.some((s) => s.description === planName(n))) n++;
  return n;
}

/** The payer's plans as Stripe has them now, or null when it can't say: the checkout then opens without a description. */
async function plansOf(customer: string, d: UserDeps): Promise<StripeSubscriptionLike[] | null> {
  try {
    return (await d.stripe.subscriptionsOf(customer)).filter(isRunning);
  } catch (e) {
    console.error(`checkout opens without a description, reading the customer's plans failed: ${messageOf(e)}`);
    return null;
  }
}

/** Opens a checkout and closes the space's earlier ones, so that only one of them can be paid (WCW-272). */
async function openOnlyCheckout(p: CheckoutSessionParams, idempotencyKey: string, d: UserDeps) {
  const session = await d.stripe.createCheckoutSession(p, idempotencyKey);
  let all: StripeCheckoutSessionLike[];
  try {
    all = await d.stripe.checkoutSessionsOf(p.customer);
  } catch (e) {
    console.error(`space ${p.spaceId}: an earlier checkout may still be open, listing them failed: ${messageOf(e)}`);
    return session;
  }
  for (const s of all) {
    if (s.status !== "open" || s.client_reference_id !== p.spaceId || s.id === session.id) continue;
    await d.stripe.expireCheckoutSession(s.id).catch((e) => console.error(`space ${p.spaceId}: checkout ${s.id} may still be open, closing it failed: ${messageOf(e)}`));
  }
  // Within its minute the key answers with the first session, even after another plan has closed it.
  const closed = all.some((s) => s.id === session.id && s.status === "expired");
  return closed ? d.stripe.createCheckoutSession(p, `${idempotencyKey}-${crypto.randomUUID()}`) : session;
}

/**
 * POST {space_id, plan, currency, ui?} with the user's access token → {url} of Stripe hosted Checkout,
 * or with ui "elements" → {client_secret} for the in-page Payment Element (WCW-130).
 */
export function checkoutHandler(d: UserDeps) {
  return (req: Request) =>
    withErrors(req, d.config, async () => {
      const token = bearer(req);
      const input = parseCheckoutBody(await req.json().catch(() => null));
      const user = await d.userScope(token);
      const ok = await user.checkoutEligibility(input.spaceId); // role, space kind, already-Pro, one-space rule
      lookupKeyFor(input.plan, input.currency, !!d.config.ladder); // refuses a plan not on sale before any count
      // Founding offers end on a date or when the places are gone; the server counts.
      let lifetimeSold = 0;
      if (input.plan === "foundingAnnual" || input.plan === "lifetime") {
        const f = await d.store.foundingStatus();
        if (!(input.plan === "lifetime" ? f.lifetime_open : f.annual_open)) throw new BillingError(409, "The founding offer has ended", "founding_closed");
        lifetimeSold = f.lifetime_sold;
      }
      const key = lookupKeyFor(input.plan, input.currency, !!d.config.ladder, lifetimeSold);
      const priceId = await d.stripe.priceIdForLookupKey(key);
      if (!priceId) throw new BillingError(503, "Pro is not on sale yet", "not_configured");

      let customer = await d.store.getCustomer(ok.user_id);
      if (!customer) {
        const created = await d.stripe.createCustomer(ok.user_id, `wcw-customer-${ok.user_id}`);
        customer = await d.store.linkCustomer(ok.user_id, created);
      }
      const mode = isLifetimeLookupKey(key) ? "payment" : "subscription";
      const plans = mode === "subscription" ? await plansOf(customer, d) : null;
      // Paid a moment ago, and Stripe's event hasn't reached the database yet: it must not be paid for again (WCW-272).
      if (plans?.some((s) => s.metadata.wcw_space_id === ok.space_id)) throw new BillingError(409, "This space already has Pro", "not_eligible");
      const nth = plans && nextPlanNumber(plans);
      // Double taps within the same minute reuse one Checkout Session.
      const minute = Math.floor((d.now ?? (() => new Date()))().getTime() / 60_000);
      const space = encodeURIComponent(ok.space_id);
      const session = await openOnlyCheckout(
        {
          mode,
          customer,
          priceId,
          spaceId: ok.space_id,
          sponsorId: ok.user_id,
          successUrl: `${d.config.appOrigin}/app/pro?checkout=success&space=${space}`,
          cancelUrl: `${d.config.appOrigin}/app/pro?checkout=cancelled&space=${space}`,
          expiresAt: (minute + 31) * 60, // Stripe minimum is 30 minutes
          ...(nth ? { description: planName(nth) } : {}),
          ...(input.ui === "elements"
            ? { ui: "elements" as const, returnUrl: `${d.config.appOrigin}/app/pro?checkout=success&space=${space}&session_id={CHECKOUT_SESSION_ID}` }
            : {}),
        },
        // Stripe refuses a key that comes back with other parameters, so the kind of session and the plan's number are in it.
        `wcw-checkout-${ok.user_id}-${ok.space_id}-${key}-${minute}${input.ui === "elements" ? "-el" : ""}${nth ? `-${nth}` : ""}`,
        d,
      );
      if (input.ui === "elements") {
        if (!session.clientSecret) throw new BillingError(502, "Checkout could not be opened", "stripe_no_secret");
        return json(200, { client_secret: session.clientSecret });
      }
      if (!session.url) throw new BillingError(502, "Checkout could not be opened", "stripe_no_url");
      return json(200, { url: session.url });
    });
}

export function parseGiftBody(body: unknown): { kind: GiftKind; currency: BillingCurrency } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.kind !== "year" && b.kind !== "lifetime") throw new BillingError(400, "Choose a gift", "bad_request");
  if (b.currency !== "EUR" && b.currency !== "CZK" && b.currency !== "USD") throw new BillingError(400, "Choose EUR, CZK or USD", "bad_request");
  return { kind: b.kind, currency: b.currency };
}

/**
 * Gift Pro (WCW-165). POST {kind: "year"|"lifetime", currency} with the buyer's
 * access token → {url} of Stripe hosted Checkout in payment mode. The gift and
 * its code are made only by the verified webhook; the success page reads them.
 */
export function giftCheckoutHandler(d: UserDeps) {
  return (req: Request) =>
    withErrors(req, d.config, async () => {
      if (!d.config.gifts) throw new BillingError(404, "Gifts are not on sale yet", "not_on_sale");
      const token = bearer(req);
      const input = parseGiftBody(await req.json().catch(() => null));
      const user = await d.userScope(token);
      const buyer = (await user.giftEligibility()).user_id;
      // Both gifts are founding offers: they end with the founding date or places.
      const f = await d.store.foundingStatus();
      if (!(input.kind === "lifetime" ? f.lifetime_open : f.annual_open)) throw new BillingError(409, "The founding offer has ended", "founding_closed");
      const key = giftLookupKeyFor(input.kind, input.currency, f.lifetime_sold);
      const priceId = await d.stripe.priceIdForLookupKey(key);
      if (!priceId) throw new BillingError(503, "Gifts are not on sale yet", "not_configured");

      let customer = await d.store.getCustomer(buyer);
      if (!customer) {
        const created = await d.stripe.createCustomer(buyer, `wcw-customer-${buyer}`);
        customer = await d.store.linkCustomer(buyer, created);
      }
      const minute = Math.floor((d.now ?? (() => new Date()))().getTime() / 60_000);
      const session = await d.stripe.createGiftCheckoutSession(
        {
          customer,
          priceId,
          buyerId: buyer,
          kind: input.kind,
          successUrl: `${d.config.appOrigin}/app/gift?checkout=success`,
          cancelUrl: `${d.config.appOrigin}/app/gift?checkout=cancelled`,
          expiresAt: (minute + 31) * 60,
        },
        `wcw-gift-${buyer}-${key}-${minute}`,
      );
      if (!session.url) throw new BillingError(502, "Checkout could not be opened", "stripe_no_url");
      return json(200, { url: session.url });
    });
}

/** POST with the user's access token → {url} of the Stripe Customer Portal for their own billing account. */
export function portalHandler(d: UserDeps) {
  return (req: Request) =>
    withErrors(req, d.config, async () => {
      const user = await d.userScope(bearer(req));
      const customer = await d.store.getCustomer(user.userId);
      if (!customer) throw new BillingError(404, "You have no Pro subscription to manage", "no_customer");
      const flow = parsePortalFlow(await req.json().catch(() => null));
      const session = await d.stripe.createPortalSession(customer, `${d.config.appOrigin}/app/pro`, flow);
      return json(200, { url: session.url });
    });
}

/** Stripe → us. `verify` must check the Stripe-Signature header against the raw body. */
export function webhookHandler(d: WebhookDeps & { verify(rawBody: string, signature: string): Promise<StripeEventLike> }) {
  return async (req: Request) => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const sig = req.headers.get("stripe-signature");
    if (!sig) return json(400, { error: "missing_signature" });
    const raw = await req.text();
    let event: StripeEventLike;
    try {
      event = await d.verify(raw, sig);
    } catch {
      return json(400, { error: "invalid_signature" });
    }
    const r = await handleWebhookEvent(event, d);
    return json(r.status, { received: true, outcome: r.outcome });
  };
}
