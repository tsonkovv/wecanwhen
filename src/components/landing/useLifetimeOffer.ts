"use client";
import { useEffect, useState } from "react";
import { billingEnv, getFoundingStatus, visitorCurrency, type FoundingStatus } from "@/lib/billing";
import { FOUNDING_LIFETIME_CAP, FOUNDING_LIFETIME_EARLY_CAP, foundingOpen, lifetimePrice, primaryCurrency, type LadderCurrency } from "@/lib/domain/priceLadder";

/**
 * The founding lifetime offer as the website shows it (WCW-D89, Plamen 2026-12-16:
 * show it on the landing). Places sold come only from the server count
 * (billing_founding_status, readable signed out); the page never invents a count.
 * Before the count loads (or if it can't), the page shows the early-bird step
 * with no "places left" line; once loaded it shows the step on sale, or hides the
 * offer when it has closed. One request per page view, shared by the bar and the card.
 */
let pending: Promise<FoundingStatus | null> | null = null;
function loadStatus(): Promise<FoundingStatus | null> {
  if (!pending) {
    const env = billingEnv();
    pending = env.supabaseUrl ? getFoundingStatus(env).catch(() => null) : Promise.resolve(null);
  }
  return pending;
}

export interface LifetimeOffer {
  open: boolean;
  /** Sold places from the server, or null until (unless) it loads. */
  sold: number | null;
  amount: number;
  early: boolean;
  /** Places left at this price; only meaningful when `sold` is known. */
  leftAtPrice: number;
  /** Places in this step: 100 early-bird, then 200. */
  stepSize: number;
}

export function useLifetimeOffer(currency: LadderCurrency): LifetimeOffer {
  const [status, setStatus] = useState<FoundingStatus | null>(null);
  useEffect(() => {
    let live = true;
    loadStatus().then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, []);
  const sold = status && Number.isFinite(status.lifetime_sold) ? status.lifetime_sold : null;
  const l = lifetimePrice(currency, sold ?? 0);
  const earlyCap = status?.lifetime_early_cap ?? FOUNDING_LIFETIME_EARLY_CAP;
  const open = foundingOpen("foundingLifetime", sold ?? 0, new Date()) && (status ? status.lifetime_open !== false : true);
  return {
    open,
    sold,
    amount: l.amount,
    early: l.step === "early",
    leftAtPrice: l.leftAtThisPrice,
    stepSize: l.step === "early" ? earlyCap : FOUNDING_LIFETIME_CAP - earlyCap,
  };
}

/** Is a year sold at the founding price today? Yes until the server says its places are gone, or the last day has passed (WCW-252). */
export function useFoundingYearly(): boolean {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let live = true;
    loadStatus().then((s) => { if (live) setOpen(foundingOpen("foundingAnnual", s?.annual_sold ?? 0, new Date()) && s?.annual_open !== false); });
    return () => { live = false; };
  }, []);
  return open;
}

/** The visitor's main currency (WCW-D89): from the page language, refined by the browser's region after load. */
export function useSiteCurrency(lang: string): LadderCurrency {
  const [main, setMain] = useState<LadderCurrency>(() => primaryCurrency(lang));
  useEffect(() => setMain(visitorCurrency(lang)), [lang]); // eslint-disable-line react-hooks/set-state-in-effect -- region is only known in the browser
  return main;
}
