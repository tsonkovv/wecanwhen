/**
 * Pro price ladder, WCW-D86 (founder chose 2026-12-16), with US dollars and the
 * early-bird lifetime step from WCW-D89 (founder card 2026-12-16 14:36 UTC). Per shared group, like
 * all of Pro (WCW-D22). Display data only: Stripe Checkout shows the
 * authoritative amount, and nothing here is shown until checkout is live and
 * LADDER_ON is switched on (Stripe and the Pro page are Emilov's, T-001/T-039).
 * No framework imports.
 */
export type LadderCurrency = "EUR" | "CZK" | "USD";
export type LadderPlan = "monthly" | "annual" | "foundingAnnual" | "foundingLifetime";

export const LADDER_ON = true;

export const LADDER_PRICES: Record<LadderCurrency, Record<LadderPlan, number>> = {
  EUR: { monthly: 6.99, annual: 59.99, foundingAnnual: 39.99, foundingLifetime: 149 },
  CZK: { monthly: 139, annual: 1190, foundingAnnual: 799, foundingLifetime: 2990 },
  USD: { monthly: 6.99, annual: 59.99, foundingAnnual: 39.99, foundingLifetime: 149 },
};

/**
 * WCW-D89: the first FOUNDING_LIFETIME_EARLY_CAP lifetime places sell at the
 * early-bird price, the rest of the 300 at `foundingLifetime` above.
 */
export const FOUNDING_LIFETIME_EARLY_CAP = 100;
export const LIFETIME_EARLY_PRICES: Record<LadderCurrency, number> = { EUR: 99, CZK: 1990, USD: 99 };

/** The lifetime price on sale after `sold` places have gone (server count). */
export function lifetimePrice(c: LadderCurrency, sold: number): { amount: number; step: "early" | "founding"; leftAtThisPrice: number } {
  if (sold < FOUNDING_LIFETIME_EARLY_CAP) {
    return { amount: LIFETIME_EARLY_PRICES[c], step: "early", leftAtThisPrice: FOUNDING_LIFETIME_EARLY_CAP - sold };
  }
  return { amount: LADDER_PRICES[c].foundingLifetime, step: "founding", leftAtThisPrice: Math.max(0, FOUNDING_LIFETIME_CAP - sold) };
}

/**
 * Which currency a visitor sees (WCW-D89, widened by WCW-D97, Plamen 2026-12-19):
 * Czech -> koruna, any other EU country -> euro, everyone else -> dollars. One
 * currency per visitor. `region` is an ISO country code if known (for example
 * from the browser locale "de-AT" -> "AT"). Without a region, English means
 * dollars and the other site languages mean euro.
 */
const EU = new Set(["AT", "BE", "BG", "HR", "CY", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]);
export function primaryCurrency(lang: string, region?: string | null): LadderCurrency {
  const r = (region ?? "").toUpperCase();
  if (lang === "cs" || r === "CZ") return "CZK";
  if (EU.has(r)) return "EUR";
  if (!r && lang !== "en") return "EUR";
  return "USD";
}

/** Founding offers end at the first of these: the date, or the group count. */
export const FOUNDING_ENDS = "2027-03-31";
export const FOUNDING_ANNUAL_CAP = 1000;
export const FOUNDING_LIFETIME_CAP = 300;

/** Founding offers are on until the end of FOUNDING_ENDS (UTC) and while places are left. */
export function foundingOpen(plan: "foundingAnnual" | "foundingLifetime", sold: number, now: Date): boolean {
  if (now.getTime() >= Date.parse(`${FOUNDING_ENDS}T23:59:59.999Z`)) return false;
  return sold < (plan === "foundingAnnual" ? FOUNDING_ANNUAL_CAP : FOUNDING_LIFETIME_CAP);
}

/** "€59.99", "$59.99", "1 190 Kč": what a person reads next to each choice. */
export function priceLabel(c: LadderCurrency, plan: LadderPlan): string {
  const n = LADDER_PRICES[c][plan];
  if (c === "EUR") return `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
  if (c === "USD") return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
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
