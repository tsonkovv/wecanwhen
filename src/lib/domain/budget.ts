/**
 * Shared monthly budget and group orders (WCW-077). Pure, no framework imports.
 * Integer minor units only. Records money; never moves it (PRODUCT-CONTRACT.md).
 *
 *  - monthScore: this month's shared costs against the space's monthly budget,
 *    who paid what, each person's fair half (or third…), and what is more or
 *    less than usual (the average of the last three months that had costs).
 *  - splitByItems: a group order where everyone had their own thing, plus
 *    delivery or tip shared equally between the people who ordered.
 *  - payBackText: the reminder a payer sends through their own chat.
 */
import { splitEqually, validateCustomSplit, type Currency, type ExpenseEntry, type Share } from "./money";

export interface BudgetExpense extends ExpenseEntry { title: string; date: string }

/** "2026-12-15" → "2026-12". */
export const monthOf = (dateISO: string) => dateISO.slice(0, 7);

/** The month before "2026-01" is "2025-12". */
export function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Same thing, typed differently: "Rent ", "rent" → "rent". */
const lineKey = (title: string) => title.trim().toLocaleLowerCase().replace(/\s+/g, " ");

/** Below this a difference to usual is noise, not news (5 % of usual, at least 1 unit). */
const notable = (diff: number, usual: number) => Math.abs(diff) >= Math.max(100, Math.round(usual * 0.05));

export interface PersonScore {
  memberId: string;
  /** Paid this month. */
  paidMinor: number;
  /** Their part of what was spent this month (by each cost's own split). */
  partMinor: number;
  /** paid - part: positive = put in more than their part so far. */
  aheadMinor: number;
  /** Average paid in the last months with costs, or null when there is no history. */
  usualMinor: number | null;
  /** paid - usual when notable, else 0; null without history. */
  vsUsualMinor: number | null;
}

export interface LineScore { title: string; totalMinor: number; usualMinor: number | null; vsUsualMinor: number | null; count: number }

export interface MonthScore {
  month: string;
  currency: Currency;
  budgetMinor: number;
  spentMinor: number;
  /** budget - spent; negative = over budget. */
  leftMinor: number;
  /** Where spending would be today if it were spread evenly over the month. */
  paceMinor: number;
  /** Spending in the same month on average over the history months, or null. */
  usualSpentMinor: number | null;
  people: PersonScore[];
  /** Biggest lines first. */
  lines: LineScore[];
}

/**
 * Scores one month for one space and currency. `memberIds` lists everyone in the
 * space so people who paid nothing still get a row. `history` = how many earlier
 * months to average (only months with at least one cost count).
 */
export function monthScore(input: {
  expenses: BudgetExpense[];
  currency: Currency;
  month: string;
  budgetMinor: number;
  memberIds: string[];
  today?: string;
  history?: number;
}): MonthScore {
  const { currency, month, memberIds } = input;
  if (!Number.isSafeInteger(input.budgetMinor) || input.budgetMinor < 0) throw new RangeError("budget must be a non-negative integer");
  const mine = input.expenses.filter((e) => e.currency === currency);
  const byMonth = new Map<string, BudgetExpense[]>();
  for (const e of mine) {
    validateCustomSplit(e.totalMinor, e.shares);
    const k = monthOf(e.date);
    byMonth.set(k, [...(byMonth.get(k) ?? []), e]);
  }
  const now = byMonth.get(month) ?? [];

  // Earlier months that had costs, nearest first.
  const past: BudgetExpense[][] = [];
  let m = month;
  for (let guard = 0; past.length < (input.history ?? 3) && guard < 24; guard++) {
    m = prevMonth(m);
    const xs = byMonth.get(m);
    if (xs?.length) past.push(xs);
  }
  const avg = (f: (xs: BudgetExpense[]) => number) => (past.length ? Math.round(past.reduce((s, xs) => s + f(xs), 0) / past.length) : null);

  const paid = (xs: BudgetExpense[], id: string) => xs.reduce((s, e) => s + (e.paidBy === id ? e.totalMinor : 0), 0);
  const part = (xs: BudgetExpense[], id: string) => xs.reduce((s, e) => s + (e.shares.find((x) => x.memberId === id)?.amountMinor ?? 0), 0);
  const ids = [...memberIds, ...new Set(now.flatMap((e) => [e.paidBy, ...e.shares.map((x) => x.memberId)]).values())].filter((id, i, a) => a.indexOf(id) === i);

  const people: PersonScore[] = ids.map((memberId) => {
    const paidMinor = paid(now, memberId);
    const partMinor = part(now, memberId);
    const usualMinor = avg((xs) => paid(xs, memberId));
    const d = usualMinor === null ? null : paidMinor - usualMinor;
    return { memberId, paidMinor, partMinor, aheadMinor: paidMinor - partMinor, usualMinor, vsUsualMinor: d === null ? null : notable(d, usualMinor!) ? d : 0 };
  });

  const groups = new Map<string, { title: string; total: number; count: number }>();
  for (const e of now) {
    const k = lineKey(e.title);
    const g = groups.get(k) ?? { title: e.title.trim(), total: 0, count: 0 };
    g.total += e.totalMinor;
    g.count += 1;
    groups.set(k, g);
  }
  const lines: LineScore[] = [...groups].map(([k, g]) => {
    const usualMinor = avg((xs) => xs.reduce((s, e) => s + (lineKey(e.title) === k ? e.totalMinor : 0), 0));
    const d = usualMinor === null || usualMinor === 0 ? null : g.total - usualMinor;
    return { title: g.title, totalMinor: g.total, count: g.count, usualMinor: usualMinor || null, vsUsualMinor: d === null ? null : notable(d, usualMinor!) ? d : 0 };
  }).sort((a, b) => b.totalMinor - a.totalMinor || a.title.localeCompare(b.title));

  const spentMinor = now.reduce((s, e) => s + e.totalMinor, 0);
  const days = daysInMonth(month);
  const day = input.today && monthOf(input.today) === month ? Number(input.today.slice(8, 10)) : input.today && input.today < month ? 0 : days;
  return {
    month,
    currency,
    budgetMinor: input.budgetMinor,
    spentMinor,
    leftMinor: input.budgetMinor - spentMinor,
    paceMinor: Math.round((input.budgetMinor * day) / days),
    usualSpentMinor: avg((xs) => xs.reduce((s, e) => s + e.totalMinor, 0)),
    people,
    lines,
  };
}

/**
 * A group order: what each person had, plus extras (delivery, tip) shared
 * equally between the people who had something. Shares always add up to the
 * total. People with 0 and no extras are left out of the split.
 */
export function splitByItems(items: Share[], extraMinor = 0): { totalMinor: number; shares: Share[] } {
  for (const x of [...items.map((i) => i.amountMinor), extraMinor]) {
    if (!Number.isSafeInteger(x) || x < 0) throw new RangeError("amounts must be non-negative integers");
  }
  const who = items.filter((i) => i.amountMinor > 0);
  if (!who.length) throw new RangeError("at least one person needs an amount");
  const extra = extraMinor > 0 ? splitEqually(extraMinor, who.map((i) => i.memberId)) : [];
  const shares = who.map((i) => ({ memberId: i.memberId, amountMinor: i.amountMinor + (extra.find((x) => x.memberId === i.memberId)?.amountMinor ?? 0) }));
  const totalMinor = shares.reduce((s, x) => s + x.amountMinor, 0);
  return { totalMinor, shares: validateCustomSplit(totalMinor, shares) };
}

/**
 * The pay-back reminder a payer sends through their own chat. Plain text for the
 * share sheet. No payment links here: how people pay is Emilov's area (payments),
 * waiting on his call.
 */
export function payBackText(o: { space: string; amount: string; latest?: string }): string {
  return `${o.space}: your part comes to ${o.amount}${o.latest ? ` (latest: ${o.latest})` : ""}. Mark it paid in WeCanWhen once you've sent it.`;
}
