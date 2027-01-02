/**
 * Costs together (WCW-216): what a space's cost list adds up to, and which
 * currency a new cost starts in. Reading costs is free (WCW-D130); the monthly
 * budget is the Pro part. No framework imports.
 */
import { balances, suggestSettlements, type Currency, type ExpenseEntry, type SettlementRecord } from "./money";
import { monthOf } from "./budget";

type Dated = { currency: Currency; totalMinor: number; date: string };

export interface CostTotal {
  currency: Currency;
  /** Everything on the list. */
  allMinor: number;
  /** The part dated in `month` ("2026-12"). */
  monthMinor: number;
}

/**
 * Who a cost is split between until somebody says otherwise: everybody in the space. Somebody who is on this
 * device only (`waiting`) is left out once others have joined: a cost with them in it would stay here too, and
 * nobody else would see it (WCW-245).
 */
export function splitBetween(members: readonly { id: string; account?: boolean }[], me: string, waiting: readonly string[]): string[] {
  const isSeen = members.some((m) => m.account && m.id !== me);
  return members.map((m) => m.id).filter((id) => !(isSeen && waiting.includes(id)));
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

/**
 * Where everyone is in one currency (WCW-226): my own balance, the payments that would even it
 * all out with mine first, and everyone who isn't even, ahead first. `only` is the one payment
 * when there is just one and it is mine: the usual case for two people, unless someone who left
 * the space is still part of a cost. Null when the shares of a cost don't add up (damaged data):
 * then nothing is claimed about anyone's balance.
 */
export function standing(currency: Currency, costs: ExpenseEntry[], settlements: SettlementRecord[], me: string) {
  let all: Map<string, number>;
  try { all = balances(currency, costs, settlements); } catch { return null; }
  const people = [...all].filter(([, n]) => n !== 0).sort((a, b) => b[1] - a[1]);
  const isMine = (p: SettlementRecord) => p.from === me || p.to === me;
  const pays = suggestSettlements(currency, all);
  return {
    mine: all.get(me) ?? 0,
    settled: people.length === 0,
    people,
    payments: [...pays.filter(isMine), ...pays.filter((p) => !isMine(p))],
    only: pays.length === 1 && isMine(pays[0]) ? pays[0] : null,
  };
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
