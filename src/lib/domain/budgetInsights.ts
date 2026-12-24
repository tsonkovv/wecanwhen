/**
 * What the Budget page says beyond the month itself (WCW-222, Plamen 2026-12-24: "put monthly
 * budget own page with even more insights and details"): earlier months, the days and weekdays
 * money goes on, one line over time. Pure, no framework imports; integer minor units, one currency
 * at a time. Every answer is null when the costs can't carry it: no insight beats a guessed one.
 */
import { categoryOf, daysInMonth, monthOf, OTHER_ID, prevMonth, type BudgetCategory, type BudgetExpense } from "./budget";
import { newestFirst } from "./costs";
import type { Currency } from "./money";

/** Months shown side by side. */
export const MONTHS_SHOWN = 6;

export interface MonthTotal { month: string; minor: number; count: number }

/** Up to six months ending with `last`, oldest first, from the first one with a cost. */
export function monthTotals(costs: readonly BudgetExpense[], currency: Currency, last: string, n = MONTHS_SHOWN): MonthTotal[] {
  const by = new Map<string, MonthTotal>();
  for (const e of costs) {
    if (e.currency !== currency) continue;
    const month = monthOf(e.date);
    const t = by.get(month) ?? { month, minor: 0, count: 0 };
    by.set(month, { month, minor: t.minor + e.totalMinor, count: t.count + 1 });
  }
  const first = [...by.keys()].sort()[0];
  const out: MonthTotal[] = [];
  for (let m = last; first && m >= first && out.length < n; m = prevMonth(m)) out.unshift(by.get(m) ?? { month: m, minor: 0, count: 0 });
  return out;
}

/** What a month usually comes to: the average of the finished months shown that had costs. */
export function usualMonth(totals: readonly MonthTotal[], now: string): number | null {
  const past = totals.filter((t) => t.month < now && t.count > 0);
  return past.length ? Math.round(past.reduce((sum, t) => sum + t.minor, 0) / past.length) : null;
}

/** Finished months in a row, back from the last one, that stayed inside today's budget. A month without costs ends the row. */
export function monthsUnder(totals: readonly MonthTotal[], budgetMinor: number, now: string): number {
  const past = totals.filter((t) => t.month < now).reverse();
  const end = past.findIndex((t) => !t.count || t.minor > budgetMinor);
  return end < 0 ? past.length : end;
}

/** level: 0 = nothing spent, 1 to 4 = from the smallest to the biggest day of the month. */
export interface DaySpend { day: number; minor: number; count: number; level: 0 | 1 | 2 | 3 | 4 }

/** Every day of a month. Levels go by rank, not by amount, so the day the rent leaves doesn't make every other day look alike. */
export function spendDays(costs: readonly BudgetExpense[], currency: Currency, month: string): DaySpend[] {
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => ({ day: i + 1, minor: 0, count: 0 }));
  for (const e of costs) {
    if (e.currency !== currency || monthOf(e.date) !== month) continue;
    const d = days[Number(e.date.slice(8, 10)) - 1];
    d.minor += e.totalMinor;
    d.count += 1;
  }
  const amounts = [...new Set(days.filter((d) => d.minor > 0).map((d) => d.minor))].sort((a, b) => a - b);
  const levelOf = (minor: number) => (minor <= 0 ? 0 : amounts.length === 1 ? 2 : 1 + Math.round((3 * amounts.indexOf(minor)) / (amounts.length - 1))) as DaySpend["level"];
  return days.map((d) => ({ ...d, level: levelOf(d.minor) }));
}

/** Days without spending, up to and including day `upTo`. */
export const quietDays = (days: readonly DaySpend[], upTo: number) => days.filter((d) => d.day <= upTo && !d.count).length;

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/**
 * The weekday most day-to-day money goes on, and what it comes to each time, from the last eight
 * weeks. Only when it holds up: three weeks of costs, that weekday on three dates or more, no single
 * day behind half of it, and half as much again as an ordinary day.
 */
export function busiestWeekday(input: { expenses: readonly BudgetExpense[]; currency: Currency; today: string; skip?: (e: BudgetExpense) => boolean }): { weekday: number; averageMinor: number } | null {
  const end = at(input.today);
  const costs = input.expenses.filter((e) => {
    const t = at(e.date);
    return e.currency === input.currency && t <= end && t > end - 56 * DAY && !input.skip?.(e);
  });
  if (!costs.length) return null;
  const start = Math.min(...costs.map((e) => at(e.date)));
  const span = Math.round((end - start) / DAY) + 1;
  if (span < 21) return null;
  const byDay = new Map<number, number>();
  for (const e of costs) byDay.set(at(e.date), (byDay.get(at(e.date)) ?? 0) + e.totalMinor);
  const total = [...byDay.values()].reduce((a, b) => a + b, 0);
  const week = Array.from({ length: 7 }, (_, weekday) => {
    const dates = [...byDay].filter(([t]) => new Date(t).getUTCDay() === weekday).map(([, minor]) => minor);
    let times = 0;
    for (let t = start; t <= end; t += DAY) if (new Date(t).getUTCDay() === weekday) times++;
    const sum = dates.reduce((a, b) => a + b, 0);
    return { weekday, averageMinor: Math.round(sum / times), dates: dates.length, sum, biggest: Math.max(0, ...dates) };
  }).sort((a, b) => b.averageMinor - a.averageMinor);
  const top = week[0];
  if (top.dates < 3 || top.biggest * 2 > top.sum || top.averageMinor < 1.5 * (total / span)) return null;
  return { weekday: top.weekday, averageMinor: top.averageMinor };
}

const lineOf = (e: BudgetExpense, lines: readonly BudgetCategory[]) => categoryOf(e.title, lines) ?? OTHER_ID;

/** One line of the budget in each of `months`. */
export function lineMonths(costs: readonly BudgetExpense[], currency: Currency, lines: readonly BudgetCategory[], id: string, months: readonly string[]): number[] {
  return months.map((m) => costsIn(costs, currency, m, { lines, id }).reduce((sum, e) => sum + e.totalMinor, 0));
}

/** A month's costs, newest first; `only`: those of one line. */
export function costsIn<T extends BudgetExpense>(costs: readonly T[], currency: Currency, month: string, only?: { lines: readonly BudgetCategory[]; id: string }): T[] {
  return newestFirst(costs.filter((e) => e.currency === currency && monthOf(e.date) === month && (!only || lineOf(e, only.lines) === only.id)));
}
