/** The budget's figures as sentences (WCW-089, WCW-150), shared by the page and its short version. */
import type { IconName } from "@/components/Icon";
import type { BudgetNote } from "@/lib/domain/budget";
import { list, tr, trn } from "@/lib/i18n";
import { monthName, type BudgetRead } from "./read";

/** The line under "€40 a day": the days left, the fixed costs set aside, and what is left overall once anything is spent. */
function daysText(n: number, budget: string, left: string | null, aside: string): string {
  if (left === null) {
    return aside
      ? trn(n, "for the {n} day left of a {budget} month, {fixed} aside.", "for the {n} days left of a {budget} month, {fixed} aside.", { budget, fixed: aside })
      : trn(n, "for the {n} day left of a {budget} month.", "for the {n} days left of a {budget} month.", { budget });
  }
  return aside
    ? trn(n, "for the {n} day left, {fixed} aside. {left} of the {budget} month left overall.", "for the {n} days left, {fixed} aside. {left} of the {budget} month left overall.", { budget, left, fixed: aside })
    : trn(n, "for the {n} day left. {left} of the {budget} month left overall.", "for the {n} days left. {left} of the {budget} month left overall.", { budget, left });
}

/** One figure that tells you what you can still do, and the line that explains it. */
export function headline({ m, fmt, whole }: BudgetRead): { big: string; small: string } | null {
  if (!m) return null;
  const budget = fmt(m.budgetMinor), spent = fmt(m.spentMinor), month = monthName(m.month);
  if (!m.budgetMinor) return { big: spent, small: m.isPast ? tr("spent that month") : tr("spent this month") };
  if (m.isOver) return { big: tr("{amount} over", { amount: fmt(-m.leftMinor) }), small: tr("{spent} spent of a {budget} budget.", { spent, budget }) };
  if (m.isPast) return { big: tr("{amount} under budget", { amount: fmt(m.leftMinor) }), small: tr("{spent} spent of a {budget} budget.", { spent, budget }) };
  if (m.perDayMinor !== null) {
    const aside = list(m.lines.filter((c) => m.fixedIds.has(c.id)).map((c) => c.name.toLocaleLowerCase()));
    return { big: tr("{amount} a day", { amount: whole(m.perDayMinor) }), small: daysText(m.daysLeft, budget, m.spentMinor === 0 ? null : fmt(m.leftMinor), aside) };
  }
  return { big: tr("{amount} left", { amount: fmt(m.leftMinor) }), small: m.daysLeft === 1 ? tr("last day of {month}", { month }) : tr("of {budget} for {month}", { budget, month }) };
}

/** "Mia paid €5 more than usual." (null name = you) */
export function usualText(name: string | null, amount: string, more: boolean): string {
  if (name === null) return more ? tr("You paid {amount} more than usual.", { amount }) : tr("You paid {amount} less than usual.", { amount });
  return more ? tr("{name} paid {amount} more than usual.", { name, amount }) : tr("{name} paid {amount} less than usual.", { name, amount });
}

/** One note under the headline as a sentence, with its icon and whether it is a warning. */
export function noteText(n: BudgetNote, { lineName, fmt, whole }: BudgetRead): { icon: IconName; text: string; warn: boolean } | null {
  switch (n.kind) {
    case "over-line":
      return { icon: "flag", warn: true, text: tr("{name} is {amount} over its plan.", { name: lineName(n.id), amount: fmt(n.overMinor) }) };
    case "unsorted":
      return { icon: "info", warn: false, text: tr("{amount} matches no line yet. Add costs from a line below and they count there.", { amount: fmt(n.minor) }) };
    case "due":
      return { icon: "calendar", warn: false, text: tr("Still to pay this month: {lines}.", { lines: list(n.lines.map((l) => `${lineName(l.id).toLocaleLowerCase()} ${fmt(l.minor)}`)) }) };
    case "last-month":
      return n.diffMinor > 0
        ? { icon: "repeat", warn: false, text: tr("{amount} more than by this day last month.", { amount: whole(n.diffMinor) }) }
        : { icon: "repeat", warn: false, text: tr("{amount} less than by this day last month.", { amount: whole(-n.diffMinor) }) };
    case "pace":
      return null; // the chart draws the pace, labelled
  }
}
