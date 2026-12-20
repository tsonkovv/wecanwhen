"use client";
/**
 * Browser side of plan intent (WCW-184, WCW-D108). The plan someone tapped is
 * kept for this tab only, as one word ("lifetime"), so sign-up, setup and a
 * sign-in on You all lead back to the same plan on the Pro page. It holds no
 * account, email, space or device data and is gone when the tab closes.
 */
import { useEffect, useState } from "react";
import { billingEnv, foundingOffers, foundingPrices, getFoundingStatus, proPrices, type BillingCurrency, type FoundingStatus } from "./billing";
import type { Lang } from "./i18n";
import { LADDER_ON } from "./domain/priceLadder";
import { intentFromSearch, isPaidIntent, type PaidIntent, type PlanIntent } from "./domain/planIntent";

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
 * "Sign in to get Pro" goes to You (Emilov's sign-in); this note brings the
 * person back to the Pro page with their plan once they are signed in. One trip only.
 */
const RETURN_KEY = "wcw.planIntent.return";
export function markReturnToPro(): void {
  try { window.sessionStorage.setItem(RETURN_KEY, "1"); } catch {}
}
export function takeReturnToPro(): PaidIntent | null {
  try {
    if (window.sessionStorage.getItem(RETURN_KEY) !== "1") return null;
    window.sessionStorage.removeItem(RETURN_KEY);
  } catch {
    return null;
  }
  return storedIntent();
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

let pending: Promise<FoundingStatus | null> | null = null;
/**
 * The server's founding count (billing_founding_status), one request per page.
 * Null while it loads or if it can't: callers then show no founding price or count.
 */
export function useFoundingStatus(): FoundingStatus | null {
  const [status, setStatus] = useState<FoundingStatus | null>(null);
  useEffect(() => {
    const env = billingEnv();
    if (!LADDER_ON || !env.supabaseUrl) return;
    let live = true;
    pending ??= getFoundingStatus(env).catch(() => null);
    pending.then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, []);
  return status;
}

/**
 * The price the Pro page will ask for this plan, as the gate echoes it. Founding
 * prices need the server's count: until it has loaded (or if it can't) the
 * founding and yearly price stays unsaid rather than guessed.
 */
export function intentPrice(plan: PaidIntent, currency: BillingCurrency, status: FoundingStatus | null, lang?: Lang): { foundingAnnual: boolean; price: string | null } {
  if (plan === "monthly") return { foundingAnnual: false, price: proPrices(currency, undefined, lang).monthly };
  const counted = !!status || !billingEnv().supabaseUrl;
  const offers = foundingOffers(status);
  const fp = foundingPrices(currency, lang, status?.lifetime_sold ?? 0);
  if (plan === "lifetime") return { foundingAnnual: false, price: offers.lifetime ? fp.lifetime : null };
  if (!counted) return { foundingAnnual: false, price: null };
  return offers.annual ? { foundingAnnual: true, price: fp.annual } : { foundingAnnual: false, price: proPrices(currency, undefined, lang).annual };
}
