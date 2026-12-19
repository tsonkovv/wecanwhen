/**
 * Gift Pro, client side (WCW-165, WCW-D100). Someone pays once for a founding
 * year or founding lifetime of Pro; the verified Stripe webhook stores the gift
 * with a code; whoever gets the code puts it on one shared space they run.
 * The browser never decides anything: it asks for a Stripe page, reads the
 * buyer's own gifts and asks the database to redeem a code.
 *
 * Off unless NEXT_PUBLIC_GIFTS=true at build time (and WCW_GIFTS=on on the
 * server): gift prices and terms wait for Plamen's OK.
 */
import { BillingRequestError, billingFailure, isStripeHostedUrl, type BillingCurrency, type BillingEnv } from "./billing";
import { tr } from "./i18n";

export type GiftKind = "year" | "lifetime";

export interface MyGift {
  code: string;
  kind: GiftKind;
  currency: BillingCurrency;
  amount_minor: number;
  paid_at: string;
  redeemed: boolean;
  redeemed_at: string | null;
  refunded: boolean;
}

export function giftsOn(flag: string | undefined = process.env.NEXT_PUBLIC_GIFTS): boolean {
  return flag === "true";
}

const ALPHABET = /^[A-HJ-NP-Z2-9]{12}$/;

/** Reads a typed or pasted code: case, spaces and dashes don't matter. null if it can't be one. */
export function cleanCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return ALPHABET.test(c) ? c : null;
}

/** "ABCD-EFGH-JKLM": easier to read aloud and type. */
export function formatCode(code: string): string {
  const c = cleanCode(code) ?? code;
  return c.length === 12 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : c;
}

/**
 * The link the buyer sends. The code rides in the #fragment, which browsers
 * never send to a server, so it stays out of logs and referrers.
 */
export function giftLink(origin: string, code: string): string {
  return `${origin}/app/gift#${formatCode(code)}`;
}

/** The code from a gift link's #fragment, if there is one. */
export function codeFromHash(hash: string): string | null {
  return cleanCode(decodeURIComponent(hash.replace(/^#/, "")));
}

/** Gift of Pro → Stripe hosted Checkout. Returns the URL to open. */
export async function createGiftCheckout(env: BillingEnv, accessToken: string, kind: GiftKind, currency: BillingCurrency): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${env.supabaseUrl}/functions/v1/billing-gift`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}`, apikey: env.anonKey },
      body: JSON.stringify({ kind, currency }),
    });
  } catch {
    throw new BillingRequestError(0, tr("Couldn’t reach payments. Check your connection and try again."));
  }
  const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
  if (!res.ok) throw new BillingRequestError(res.status, billingFailure(res.status, data.message));
  if (!isStripeHostedUrl(data.url)) throw new BillingRequestError(502, tr("Checkout could not be opened. Please try again."));
  return data.url;
}

/** What redeeming answered, in words for the person. */
export type RedeemResult = { ok: true; kind: GiftKind; proUntil: string | null } | { ok: false; message: string };

export function redeemMessage(r: { ok?: boolean; error?: string } | null): string {
  return r?.error === "bad_code"
    ? tr("That gift code doesn’t work. Check it and try again.")
    : tr("Something went wrong. Check your connection and try again.");
}

/** The database's refusals (English) in the person's language. */
export function redeemRefusal(message: string | undefined): string {
  const m = message ?? "";
  if (/already used/i.test(m)) return tr("This gift was already used.");
  if (/already has Pro/i.test(m)) return tr("This space already has Pro. Pick another space, or use the gift when Pro ends.");
  if (/owner or an admin/i.test(m)) return tr("Only the owner or an admin of this space can add a gift.");
  if (/shared spaces/i.test(m)) return tr("Gifts are for shared spaces. Your personal space stays free.");
  if (/archived/i.test(m)) return tr("This space is archived.");
  if (/Too many tries/i.test(m)) return tr("Too many tries. Try again in an hour.");
  return tr("Something went wrong. Check your connection and try again.");
}
