/**
 * Spend goals (WCW-227, Plamen 2026-12-24: "adding spend goals and graph showing how you meet
 * them and performance vs history"): an amount to stay under each month, on one line of the budget
 * or on the whole month. The plan says what a line may cost; a goal is what you are trying for.
 * Pure, no framework imports; integer minor units, one currency at a time.
 */
import { categoryKey, cleanGoals, daysInMonth, lineByKey, notable, paceEnd, usualMonths, type BudgetCategory, type BudgetExpense, type SpendGoal } from "./budget";
import { costsIn, lineMonths, monthTotals, spendDays } from "./budgetInsights";
import type { BudgetMonth } from "./budgetMonth";
import type { Currency } from "./money";

/** The goals with this one added or changed; the goal its line had before gives way. */
export function withGoal(goals: readonly SpendGoal[], goal: SpendGoal, lines: readonly BudgetCategory[]): SpendGoal[] {
  const others = goals.filter((g) => g.id === goal.id || g.line !== goal.line);
  return cleanGoals(others.some((g) => g.id === goal.id) ? others.map((g) => (g.id === goal.id ? goal : g)) : [...others, goal], lines);
}

/** Still running: on-track, fast (heading over), over. Finished: met, missed, none (nobody noted a cost that month). */
export type GoalState = "on-track" | "fast" | "over" | "met" | "missed" | "none";

export interface GoalScore {
  goal: SpendGoal;
  /** The budget's line; null = the whole month. */
  lineId: string | null;
  capMinor: number;
  spentMinor: number;
  /** Below 0 = over the goal. */
  leftMinor: number;
  state: GoalState;
  /** Where the month is heading; null when that can't be said fairly. */
  endMinor: number | null;
  /** What a usual month comes to, and how much of it is spent by this day. */
  usualMinor: number | null;
  usualByNowMinor: number | null;
  /** Up to six months, oldest first; the last one is still going on. */
  months: { month: string; minor: number; /** any cost at all that month */ hasCosts: boolean }[];
  /** Finished months that stayed under the goal, of those with costs. */
  kept: { under: number; of: number };
}

/** Each day of a usual month: the average of the last three, for one line or for everything. Null when nothing was spent in them. */
export function usualDaily(costs: readonly BudgetExpense[], currency: Currency, month: string, only?: { lines: readonly BudgetCategory[]; id: string }): number[] | null {
  const months = usualMonths(costs, currency, month);
  const out = Array.from({ length: daysInMonth(month) }, () => 0);
  for (const m of months) {
    // The 31st lands on the last day of a shorter month, so the month still comes to the same.
    for (const d of spendDays(costsIn(costs, currency, m, only), currency, m)) out[Math.min(d.day, out.length) - 1] += d.minor / months.length;
  }
  return out.some((n) => n > 0) ? out : null;
}

/** How each goal is doing in the month looked at (`m`), the whole month first, then the budget's own order. */
export function goalScores({ goals, costs, currency, m, now }: {
  goals: readonly SpendGoal[]; costs: readonly BudgetExpense[]; currency: Currency; m: BudgetMonth; /** the month still going on */ now: string;
}): GoalScore[] {
  const totals = monthTotals(costs, currency, now);
  const at = (g: SpendGoal) => (g.line ? m.lines.indexOf(lineByKey(g.line, m.lines)!) : -1);
  return cleanGoals(goals, m.lines).sort((a, b) => at(a) - at(b)).map((goal) => {
    const lineId = lineByKey(goal.line, m.lines)?.id ?? null;
    const row = m.rows.find((r) => r.id === lineId);
    const spentMinor = lineId ? row?.spentMinor ?? 0 : m.spentMinor;
    const cap = goal.capMinor;
    const perLine = lineId ? lineMonths(costs, currency, m.lines, lineId, totals.map((t) => t.month)) : totals.map((t) => t.minor);
    const months = totals.map((t, i) => ({ month: t.month, minor: perLine[i], hasCosts: t.count > 0 }));
    const finished = months.filter((x) => x.month < now && x.hasCosts);
    const usual = usualDaily(costs, currency, m.month, lineId ? { lines: m.lines, id: lineId } : undefined);
    const usualMinor = usual && Math.round(usual.reduce((a, b) => a + b, 0));
    const usualByNowMinor = usual && Math.round(usual.slice(0, m.day).reduce((a, b) => a + b, 0));
    const endMinor = m.isPast || !spentMinor ? null : expectedEnd({ costs, currency, m, lineId, spentMinor, usualMinor, usualByNowMinor });
    // Fast: it ends over the goal, and it is already ahead of a month that would just meet it.
    const course = usualMinor && usualByNowMinor !== null ? Math.round((cap * usualByNowMinor) / usualMinor) : 0;
    const state: GoalState = m.isPast ? (!months.find((x) => x.month === m.month)?.hasCosts && !m.spentMinor ? "none" : spentMinor <= cap ? "met" : "missed")
      : spentMinor > cap ? "over"
      : endMinor !== null && endMinor > cap && notable(endMinor - cap, cap) && spentMinor > course ? "fast" : "on-track";
    return {
      goal, lineId, capMinor: cap, spentMinor, leftMinor: cap - spentMinor, state, endMinor, usualMinor, usualByNowMinor, months,
      kept: { under: finished.filter((x) => x.minor <= cap).length, of: finished.length },
    };
  });
}

/**
 * Where a running month is heading. One line of the budget has few costs, so today's pace says
 * little about it: what usually still comes after this day does. Without earlier months it is the
 * pace, from three costs on. Rent and bills are paid once, so they have no forecast. The whole
 * month goes by the pace of its day-to-day costs, like the page's headline.
 */
function expectedEnd({ costs, currency, m, lineId, spentMinor, usualMinor, usualByNowMinor }: {
  costs: readonly BudgetExpense[]; currency: Currency; m: BudgetMonth; lineId: string | null; spentMinor: number; usualMinor: number | null; usualByNowMinor: number | null;
}): number | null {
  if (!lineId) {
    const fixed = m.rows.filter((r) => m.fixedIds.has(r.id));
    const sum = (of: "plannedMinor" | "spentMinor") => fixed.reduce((n, r) => n + r[of], 0);
    return paceEnd({ flexSpentMinor: m.flexSpentMinor, fixedMinor: Math.max(sum("plannedMinor"), sum("spentMinor")), day: m.day, days: m.days });
  }
  if (m.fixedIds.has(lineId)) return null;
  if (usualMinor && usualByNowMinor !== null) return spentMinor + Math.max(0, usualMinor - usualByNowMinor);
  return costsIn(costs, currency, m.month, { lines: m.lines, id: lineId }).length < 3 ? null : paceEnd({ flexSpentMinor: spentMinor, fixedMinor: 0, day: m.day, days: m.days });
}

/** A round figure near an amount, the way people pick one: fives under a hundred, tens under five hundred, then fifties, hundreds. */
export function roundFigure(minor: number, how: (n: number) => number = Math.round): number {
  const units = minor / 100;
  const step = units < 20 ? 1 : units < 100 ? 5 : units < 500 ? 10 : units < 2_000 ? 50 : units < 10_000 ? 100 : 500;
  return how(units / step) * step * 100;
}

export interface GoalIdea { kind: "less" | "usual" | "plan" | "best"; minor: number }

/** Amounts to choose from, each once: a tenth less than usual, the usual, the plan, the best month so far. */
export function goalIdeas({ usualMinor, planMinor, pastMinor }: { usualMinor: number | null; planMinor: number; pastMinor: readonly number[] }): GoalIdea[] {
  const best = Math.min(...pastMinor.filter((n) => n > 0));
  const all: GoalIdea[] = [
    ...(usualMinor ? [{ kind: "less" as const, minor: roundFigure(usualMinor * 0.9) }, { kind: "usual" as const, minor: roundFigure(usualMinor) }] : []),
    { kind: "plan", minor: planMinor },
    { kind: "best", minor: Number.isFinite(best) ? Math.ceil(best / 100) * 100 : 0 },
  ];
  return all.filter((x, i) => x.minor > 0 && all.findIndex((y) => y.minor === x.minor) === i);
}

/** Where a first goal would help: up to two of the biggest day-to-day lines without one, with two finished months to go by. */
export function goalStarts({ costs, currency, m, goals }: { costs: readonly BudgetExpense[]; currency: Currency; m: BudgetMonth; goals: readonly SpendGoal[] }): { line: string; capMinor: number; usualMinor: number }[] {
  const months = usualMonths(costs, currency, m.month);
  return m.lines
    .filter((c) => !m.fixedIds.has(c.id) && !goals.some((g) => lineByKey(g.line, m.lines)?.id === c.id))
    .filter((c) => lineMonths(costs, currency, m.lines, c.id, months).filter((n) => n > 0).length >= 2)
    .map((c) => ({ line: categoryKey(c), usualMinor: m.rows.find((r) => r.id === c.id)?.usualMinor ?? 0 }))
    .sort((a, b) => b.usualMinor - a.usualMinor)
    .slice(0, 2)
    .map((x) => ({ line: x.line, capMinor: roundFigure(x.usualMinor * 0.9), usualMinor: x.usualMinor }));
}
