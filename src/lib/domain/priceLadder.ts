/**
 * Pro price ladder, WCW-D86 (founder chose 2026-12-16). Per shared group, like
 * all of Pro (WCW-D22). Display data only: Stripe Checkout shows the
 * authoritative amount. LADDER_ON is on since 2026-12-16 (Plamen: the app shows
 * the same prices as the website). Stripe products must match before checkout goes live (Emilov, T-061).
 * No framework imports.
 */
export type LadderCurrency = "EUR" | "CZK";
export type LadderPlan = "monthly" | "annual" | "foundingAnnual" | "foundingLifetime";

export const LADDER_ON = true;

export const LADDER_PRICES: Record<LadderCurrency, Record<LadderPlan, number>> = {
  EUR: { monthly: 6.99, annual: 59.99, foundingAnnual: 39.99, foundingLifetime: 149 },
  CZK: { monthly: 139, annual: 1190, foundingAnnual: 799, foundingLifetime: 2990 },
};

/** Founding offers end at the first of these: the date, or the group count. */
export const FOUNDING_ENDS = "2027-03-31";
export const FOUNDING_ANNUAL_CAP = 1000;
export const FOUNDING_LIFETIME_CAP = 300;

/** Founding offers are on until the end of FOUNDING_ENDS (UTC) and while places are left. */
export function foundingOpen(plan: "foundingAnnual" | "foundingLifetime", sold: number, now: Date): boolean {
  if (now.getTime() >= Date.parse(`${FOUNDING_ENDS}T23:59:59.999Z`)) return false;
  return sold < (plan === "foundingAnnual" ? FOUNDING_ANNUAL_CAP : FOUNDING_LIFETIME_CAP);
}

/** "€59.99", "1 190 Kč": what a person reads next to each choice. */
export function priceLabel(c: LadderCurrency, plan: LadderPlan): string {
  const n = LADDER_PRICES[c][plan];
  if (c === "EUR") return `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
  return `${n.toLocaleString("cs-CZ").replace(/ /g, " ")} Kč`;
}

/** Yearly against twelve months, rounded down: the "save" line under yearly. */
export function yearlySavingPct(c: LadderCurrency, plan: "annual" | "foundingAnnual" = "annual"): number {
  const p = LADDER_PRICES[c];
  return Math.floor((1 - p[plan] / (p.monthly * 12)) * 100);
}

/**
 * When the upgrade offer may be shown (never at sign-up): the trial's last two
 * days, or a group that just hit its Free size. Lifetime is offered only on the
 * trial sheet, as the third choice.
 */
export function offerMoment(o: { trialDaysLeft: number | null; hitFreeCap: boolean; firstSession: boolean }): "trial-ending" | "cap" | null {
  if (o.firstSession) return null;
  if (o.trialDaysLeft !== null && o.trialDaysLeft <= 2 && o.trialDaysLeft >= 0) return "trial-ending";
  if (o.hitFreeCap) return "cap";
  return null;
}
