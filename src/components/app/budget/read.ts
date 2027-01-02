/**
 * What the budget screens read from the app's data: one month of one space, with the words and
 * colours that go with it (WCW-223). The sums are in lib/domain/budgetMonth.ts.
 */
import { todayISO } from "@/lib/dates";
import { monthOf, OTHER_ID, type SpendGoal } from "@/lib/domain/budget";
import { goalScores, type GoalScore } from "@/lib/domain/budgetGoals";
import { BUDGET_KINDS, readMonth, type BudgetMonth } from "@/lib/domain/budgetMonth";
import { spaceCurrency } from "@/lib/domain/costs";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { formatLocale, tr, trc } from "@/lib/i18n";
import { ME, memberName, type Budget, type Expense, type Space, type State } from "@/lib/store";
import { hues, type Hue } from "@/components/app/BudgetChart";

export interface BudgetRead {
  s: State;
  sp: Space;
  /** The space's costs in the budget's currency, every month. */
  costs: Expense[];
  currency: Currency;
  saved: Budget | undefined;
  /** Null when a cost's split is damaged: the Costs list still shows it. */
  m: BudgetMonth | null;
  fmt: (minor: number) => string;
  /** Rounded to whole units, for a figure read at a glance. */
  whole: (minor: number) => string;
  hueOf: (line: string) => Hue | "other";
  lineName: (line: string) => string;
  person: (id: string) => string;
}

export function readBudget(s: State, sp: Space, month = monthOf(todayISO())): BudgetRead {
  const saved = s.budgets.find((b) => b.spaceId === sp.id && b.monthlyMinor > 0);
  // A new budget starts in the currency most of this space's costs use, else the profile's.
  const currency = saved?.currency ?? spaceCurrency(s.expenses, sp.id, s.profile.currency);
  const costs = s.expenses.filter((e) => e.spaceId === sp.id && e.currency === currency);
  const lines = saved?.categories ?? [];
  const hue = hues(lines);
  const fmt = (minor: number) => formatMoney({ amountMinor: minor, currency }, formatLocale());
  return {
    s, sp, costs, currency, saved,
    m: readMonth({ expenses: costs, currency, month, today: todayISO(), budgetMinor: saved?.monthlyMinor ?? 0, lines, memberIds: sp.members.map((x) => x.id) }),
    fmt,
    whole: (minor) => fmt(Math.round(minor / 100) * 100),
    hueOf: (line) => (line === OTHER_ID ? "other" : hue.get(line) ?? "red"),
    lineName: (line) => (line === OTHER_ID ? tr("Other") : lines.find((c) => c.id === line)?.name ?? ""),
    person: (id) => (id === ME ? trc("person", "You") : memberName(s, id)),
  };
}

/** How the spend goals did in the month read (WCW-227); `goals`: others than the saved ones, such as one still being typed. */
export const readGoals = ({ m, saved, costs, currency }: BudgetRead, goals: readonly SpendGoal[] = saved?.goals ?? []): GoalScore[] =>
  m && saved && goals.length ? goalScores({ goals, costs, currency, m, now: monthOf(todayISO()) }) : [];

/** What a goal is about, by name. */
export const goalName = (g: GoalScore, b: BudgetRead) => (g.lineId ? b.lineName(g.lineId) : tr("Whole month"));

/** The space Today's budget card is about: the one being looked at, else the first couple, then household. */
export function budgetSpace(s: State): Space | undefined {
  const active = s.activeSpaceId ? s.spaces.find((x) => x.id === s.activeSpaceId) : undefined;
  if (active) return BUDGET_KINDS.has(active.kind) || s.budgets.some((b) => b.spaceId === active.id && b.monthlyMinor > 0) ? active : undefined;
  const withBudget = s.spaces.find((x) => x.kind !== "personal" && s.budgets.some((b) => b.spaceId === x.id && b.monthlyMinor > 0));
  return withBudget ?? s.spaces.find((x) => x.kind === "couple") ?? s.spaces.find((x) => BUDGET_KINDS.has(x.kind));
}

const inMonth = (month: string, options: Intl.DateTimeFormatOptions) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(formatLocale(), { ...options, timeZone: "UTC" });
/** "December"; with its year once that isn't this one. */
export const monthName = (month: string, now = monthOf(todayISO())) => inMonth(month, month.slice(0, 4) === now.slice(0, 4) ? { month: "long" } : { month: "long", year: "numeric" });
export const monthShort = (month: string) => {
  const short = inMonth(month, { month: "short" }).replace(/\.$/, "");
  // Bulgarian has no short month names, only "01": the first letters of the long one say more.
  return /^\d/.test(short) ? inMonth(month, { month: "long" }).slice(0, 3) : short;
};
