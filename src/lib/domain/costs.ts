/**
 * Costs together (WCW-216): what a space's cost list adds up to, and which
 * currency a new cost starts in. Reading costs is free (WCW-D130); the monthly
 * budget is the Pro part. No framework imports.
 */
import type { Currency } from "./money";
import { monthOf } from "./budget";

type Dated = { currency: Currency; totalMinor: number; date: string };

export interface CostTotal {
  currency: Currency;
  /** Everything on the list. */
  allMinor: number;
  /** The part dated in `month` ("2026-12"). */
  monthMinor: number;
}

/** One total per currency, never added across currencies. The currency used most comes first. */
export function costTotals(costs: readonly Dated[], month: string): CostTotal[] {
  const by = new Map<Currency, CostTotal & { n: number }>();
  for (const c of costs) {
    const t = by.get(c.currency) ?? { currency: c.currency, allMinor: 0, monthMinor: 0, n: 0 };
    t.n += 1;
    t.allMinor += c.totalMinor;
    if (monthOf(c.date) === month) t.monthMinor += c.totalMinor;
    by.set(c.currency, t);
  }
  return [...by.values()].sort((a, b) => b.n - a.n).map(({ currency, allMinor, monthMinor }) => ({ currency, allMinor, monthMinor }));
}

/** Newest day first; the same day keeps the order given (new costs are put at the front). */
export function newestFirst<T extends { date: string }>(costs: readonly T[]): T[] {
  return [...costs].sort((a, b) => b.date.localeCompare(a.date));
}

/** The currency a new cost or budget starts in: what this space already uses most, else the person's own. */
export function spaceCurrency(costs: readonly { spaceId: string; currency: Currency }[], spaceId: string, own: Currency): Currency {
  const n = new Map<Currency, number>();
  for (const e of costs) if (e.spaceId === spaceId) n.set(e.currency, (n.get(e.currency) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? own;
}

/**
 * Euro was the built-in default for anyone who skipped setup (joined from a link,
 * or signed up before WCW-D97). In Czechia that person's costs should start in Kč:
 * true only when nothing was ever written in money, so no sum changes its meaning.
 */
export function startsInKoruna(
  s: { profile: { currency: Currency }; expenses: readonly unknown[]; settlements: readonly unknown[]; budgets: readonly unknown[] },
  here: string,
): boolean {
  return here === "CZK" && s.profile.currency === "EUR" && !s.expenses.length && !s.settlements.length && !s.budgets.length;
}
