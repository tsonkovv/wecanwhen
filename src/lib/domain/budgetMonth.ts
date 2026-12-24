/**
 * One month of a space's money, read once for every part of the Budget page and for the short
 * version on Today and in the space (WCW-223), so no two places can disagree about a figure.
 * Pure, no framework imports; integer minor units, one currency at a time.
 */
import { categoryOf, categoryScores, daysInMonth, monthOf, monthScore, type BudgetCategory, type BudgetExpense, type CategoryScore, type PersonScore } from "./budget";
import type { Currency } from "./money";

export interface BudgetMonth {
  month: string;
  isPast: boolean;
  /** Today's day of the month; the last day once the month is over. */
  day: number;
  days: number;
  /** Today counts: it can still be spent on. 0 for a finished month. */
  daysLeft: number;
  budgetMinor: number;
  spentMinor: number;
  /** Below 0 = over budget. */
  leftMinor: number;
  isOver: boolean;
  /** A month here usually comes to this (the last three that had costs); null without earlier months. */
  usualMinor: number | null;
  /** The part of it that isn't rent or bills; null without earlier months, or without such lines to set aside. */
  usualFlexMinor: number | null;
  /** The budget's own lines; `rows` is what went on each, with "Other" when a cost matches none. */
  lines: readonly BudgetCategory[];
  rows: CategoryScore[];
  /** Rent and bills land in one go, so the daily figure sets them aside. */
  fixedIds: ReadonlySet<string>;
  flexPlanMinor: number;
  flexSpentMinor: number;
  /** What can still be spent a day; null when that is not a fair question (no day-to-day plan, over budget, last day, finished). */
  perDayMinor: number | null;
  /** What the charts count: day-to-day costs against their plan, or every cost against the whole budget. */
  basis: "day-to-day" | "whole";
  people: PersonScore[];
}

const FIXED = new Set(["rent", "bills"]);

/** Null when a cost's split doesn't add up: the Costs list still shows it, a sum here would be wrong. */
export function readMonth(input: {
  expenses: BudgetExpense[]; currency: Currency; month: string; today: string; budgetMinor: number; lines: readonly BudgetCategory[]; memberIds: string[];
}): BudgetMonth | null {
  const { expenses, currency, month, today, budgetMinor, lines } = input;
  let score, rows: CategoryScore[];
  try {
    score = monthScore({ expenses, currency, month, budgetMinor, memberIds: input.memberIds, today });
    rows = lines.length ? categoryScores({ expenses, currency, month, categories: lines }) : [];
  } catch {
    return null;
  }
  const days = daysInMonth(month);
  const isPast = month < monthOf(today);
  const day = isPast ? days : Number(today.slice(8, 10));
  const daysLeft = isPast ? 0 : days - day + 1;
  const spentMinor = score.spentMinor;
  const isOver = budgetMinor > 0 && spentMinor > budgetMinor;
  const fixedIds = new Set(lines.filter((c) => c.preset && FIXED.has(c.preset)).map((c) => c.id));
  const fixed = rows.filter((r) => fixedIds.has(r.id));
  const flexPlanMinor = Math.max(0, budgetMinor - fixed.reduce((n, r) => n + r.plannedMinor, 0));
  const flexSpentMinor = spentMinor - fixed.reduce((n, r) => n + r.spentMinor, 0);
  const flexes = flexPlanMinor > 0 && !isPast && !isOver;
  return {
    month, isPast, day, days, daysLeft, budgetMinor, spentMinor,
    leftMinor: budgetMinor - spentMinor,
    isOver,
    usualMinor: score.usualSpentMinor,
    usualFlexMinor: score.usualSpentMinor === null || !fixed.length ? null : Math.max(0, score.usualSpentMinor - fixed.reduce((n, r) => n + (r.usualMinor ?? 0), 0)),
    lines, rows, fixedIds, flexPlanMinor, flexSpentMinor,
    perDayMinor: flexes && daysLeft > 1 ? Math.max(0, Math.floor((flexPlanMinor - flexSpentMinor) / daysLeft)) : null,
    basis: flexes ? "day-to-day" : "whole",
    people: score.people,
  };
}

/** What each day of the month came to, on the month's own basis: one rent day would flatten all the others. */
export function dailyMinor(costs: readonly BudgetExpense[], currency: Currency, m: BudgetMonth): number[] {
  const out = Array.from({ length: m.days }, () => 0);
  for (const e of costs) {
    if (e.currency !== currency || monthOf(e.date) !== m.month) continue;
    const line = m.basis === "day-to-day" ? categoryOf(e.title, m.lines) : null;
    if (line && m.fixedIds.has(line)) continue;
    out[Number(e.date.slice(8, 10)) - 1] += e.totalMinor;
  }
  return out;
}

type SpaceLike = { id: string; kind: string };
type Money<T> = { activeSpaceId: string | null; spaces: readonly T[]; budgets: readonly { spaceId: string; monthlyMinor: number }[]; expenses: readonly { spaceId: string }[] };

/** Kinds of space that live on one budget; the others mostly split what they do together. */
export const BUDGET_KINDS: ReadonlySet<string> = new Set(["couple", "household", "family"]);

const hasBudget = <T,>(s: Money<T>, id: string) => s.budgets.some((b) => b.spaceId === id && b.monthlyMinor > 0);

/** The spaces the page can show: every shared one, then your own once it has a cost (or when it is all there is). */
export function budgetSpaces<T extends SpaceLike>(s: Money<T>): T[] {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const own = s.spaces.filter((x) => x.kind === "personal");
  return [...shared, ...own.filter((x) => !shared.length || hasBudget(s, x.id) || s.expenses.some((e) => e.spaceId === x.id))];
}

/** The one it opens on: asked for in the address, being looked at, has a budget, a couple, a household; else the first. */
export function startSpace<T extends SpaceLike>(s: Money<T>, asked: string | null): T | undefined {
  const all = budgetSpaces(s);
  return (
    all.find((x) => x.id === asked) ??
    all.find((x) => x.id === s.activeSpaceId) ??
    all.find((x) => hasBudget(s, x.id)) ??
    all.find((x) => x.kind === "couple") ??
    all.find((x) => BUDGET_KINDS.has(x.kind)) ??
    all[0]
  );
}
