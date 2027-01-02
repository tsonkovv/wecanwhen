"use client";
/**
 * Browser side of plan intent (WCW-184, WCW-D108). The plan someone tapped is
 * kept for this tab only, as one word ("lifetime"), so sign-up, setup and a
 * sign-in on You all lead back to the same plan on the Pro page. It holds no
 * account, email, space or device data and is gone when the tab closes.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { billingEnv, foundingOffers, foundingPrices, getFoundingStatus, proPrices, yearlyDeal, type BillingCurrency, type FoundingStatus, type YearlyDeal } from "./billing";
import type { Lang } from "./i18n";
import { LADDER_ON } from "./domain/priceLadder";
import { intentFromSearch, isPaidIntent, proHref, type PaidIntent, type PlanIntent } from "./domain/planIntent";

const KEY = "wcw.planIntent";

export function rememberIntent(plan: PlanIntent): void {
  try {
    if (plan === "free") window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, plan);
  } catch {}
}

export function storedIntent(): PaidIntent | null {
  try {
    const v = window.sessionStorage.getItem(KEY);
    return isPaidIntent(v) ? v : null;
  } catch {
    return null;
  }
}

export function forgetIntent(): void {
  try { window.sessionStorage.removeItem(KEY); window.sessionStorage.removeItem(RETURN_KEY); } catch {}
}

/**
 * "Sign in to get Pro" and "Sign in to try Pro free" go to You (Emilov's sign-in); this note brings
 * the person back to the Pro page once they are signed in, with the plan if they picked one. Without
 * one they were left on You (WCW-252). One trip only.
 */
const RETURN_KEY = "wcw.planIntent.return";
export function markReturnToPro(): void {
  try { window.sessionStorage.setItem(RETURN_KEY, "1"); } catch {}
}
/** Where to go now, or null when nobody asked to be brought back. */
export function takeReturnToPro(): string | null {
  try {
    if (window.sessionStorage.getItem(RETURN_KEY) !== "1") return null;
    window.sessionStorage.removeItem(RETURN_KEY);
  } catch {
    return null;
  }
  const plan = storedIntent();
  return plan ? proHref(plan) : "/app/pro";
}

/** The paid plan this visit is about: the link's `?plan=` first (and remembered), else the tab's note. */
export function currentIntent(): PaidIntent | null {
  if (typeof window === "undefined") return null;
  const linked = intentFromSearch(window.location.search);
  if (linked) {
    rememberIntent(linked);
    return linked === "free" ? null : linked;
  }
  return storedIntent();
}

/** Read once after hydration (static export has no request). */
export function useIntent(): PaidIntent | null {
  const [plan, setPlan] = useState<PaidIntent | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration
  useEffect(() => setPlan(currentIntent()), []);
  return plan;
}

/** After this long the count is treated as "couldn't load": a price that comes in later would jump under the thumb. */
const COUNT_WAIT_MS = 8000;
/** A build without a server (nothing can be bought there): the regular prices, no founding offer. */
const NO_SERVER: FoundingStatus = { ends: "", annual_sold: 0, annual_cap: 0, annual_open: false, lifetime_sold: 0, lifetime_cap: 0, lifetime_open: false };
const asksServer = () => LADDER_ON && !!billingEnv().supabaseUrl;

/** "loading" until the server has answered; "failed" when it can't: then nobody guesses a yearly price. */
interface Count { status: FoundingStatus | null; state: "loading" | "ready" | "failed" }
const LOADING: Count = { status: null, state: "loading" };
const REGULAR: Count = { status: NO_SERVER, state: "ready" };

// One count for every price on screen: the first screen, the plans and an offer sheet can't disagree,
// and "Try again" in one place answers all of them.
let count: Count = LOADING;
let asking: Promise<void> | null = null;
let askedAt = 0;
/** An installed app stays open for days: an older count is asked for again wherever a price shows (WCW-252). */
const COUNT_FRESH_MS = 60_000;
const watchers = new Set<() => void>();
const say = (next: Count) => { count = next; watchers.forEach((w) => w()); };

function askFounding(again = false): Promise<void> {
  if (asking) return asking;
  if (count.state === "ready" && !again && Date.now() - askedAt < COUNT_FRESH_MS) return Promise.resolve();
  askedAt = Date.now();
  if (count.state === "failed") say(LOADING);
  asking = Promise.race([
    getFoundingStatus(billingEnv()).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), COUNT_WAIT_MS)),
  ]).then((status) => {
    asking = null;
    if (status) say({ status, state: "ready" });
    // The price on screen stays while a later answer is on its way, and if it never comes: the server checks it again.
    else if (count.state !== "ready") say({ status: null, state: "failed" });
  });
  return asking;
}

function watchCount(cb: () => void): () => void {
  watchers.add(cb);
  const ask = () => { if (asksServer() && document.visibilityState !== "hidden") void askFounding(); };
  ask();
  document.addEventListener("visibilitychange", ask);
  return () => { watchers.delete(cb); document.removeEventListener("visibilitychange", ask); };
}

const askAgain = () => void askFounding(true);

/** Right before paying: the count as the server has it now. Null when it can't be asked; then the server decides alone. */
export async function currentFounding(): Promise<FoundingStatus | null> {
  if (!asksServer()) return null;
  await askFounding();
  return count.status;
}

export interface Founding extends Count {
  /** Ask now: after "failed", or when the server says that the count here is old. */
  retry: () => void;
}

/**
 * The server's founding count (billing_founding_status), one request for every price on screen.
 * WCW-252: the Pro page showed 1 190 Kč first and 799 Kč a moment later, because a price was drawn
 * before the count was there. Now a price waits for it.
 */
export function useFounding(): Founding {
  const seen = useSyncExternalStore(watchCount, () => count, () => LOADING);
  return { ...(asksServer() ? seen : REGULAR), retry: askAgain };
}

/** What a year costs right now in this visitor's currency, and whether that is known yet. */
export function useYearlyDeal(currency: BillingCurrency): { deal: YearlyDeal | null; state: Founding["state"] } {
  const { status, state } = useFounding();
  return { deal: yearlyDeal(currency, status), state };
}

/**
 * The price the Pro page will ask for this plan, as the gate echoes it. Founding
 * prices need the server's count: until it has loaded (or if it can't) the
 * founding and yearly price stays unsaid rather than guessed.
 */
export function intentPrice(plan: PaidIntent, currency: BillingCurrency, status: FoundingStatus | null, lang?: Lang): { foundingAnnual: boolean; price: string | null } {
  if (plan === "monthly") return { foundingAnnual: false, price: proPrices(currency, undefined, lang).monthly };
  if (plan === "lifetime") return { foundingAnnual: false, price: foundingOffers(status).lifetime ? foundingPrices(currency, lang, status?.lifetime_sold ?? 0).lifetime : null };
  const deal = yearlyDeal(currency, asksServer() ? status : NO_SERVER, lang);
  return { foundingAnnual: !!deal?.founding, price: deal?.price ?? null };
}
