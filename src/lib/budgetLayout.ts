/**
 * The cards under the month on the Budget page, in the order each person puts them (WCW-227).
 * The month itself always stays on top. Kept in device prefs (./prefs.ts, `budgetLayout`).
 */
import { visibleCards, type CardLayout } from "./cardLayout";
import { msg } from "./i18n/msg";

export const BUDGET_CARDS = ["lines", "goals", "months", "days", "people", "costs"] as const;
export type BudgetCard = (typeof BUDGET_CARDS)[number];
export type BudgetLayout = CardLayout<BudgetCard>;

export const BUDGET_CARD_META: Record<BudgetCard, { label: string; hint: string }> = {
  lines: { label: msg("Where it goes"), hint: msg("What is left in each category") },
  goals: { label: msg("Spend goals"), hint: msg("What you want to stay under") },
  months: { label: msg("Month by month"), hint: msg("How the months compare") },
  days: { label: msg("When you spend"), hint: msg("The month as a calendar") },
  people: { label: msg("Who paid what"), hint: msg("What each of you paid") },
  costs: { label: msg("Costs"), hint: msg("Every cost of the month") },
};

/** The page before anyone arranges it: everything, in this order. */
export const BUDGET_LAYOUT: BudgetLayout = { order: [...BUDGET_CARDS], hidden: [] };

export const budgetCards = (saved: BudgetLayout | null): BudgetCard[] => visibleCards(saved ?? BUDGET_LAYOUT);

const isCard = (v: unknown): v is BudgetCard => BUDGET_CARDS.includes(v as BudgetCard);

/** Repair a stored layout: unknown cards dropped, repeats removed; a card that is new since then comes last, shown. */
export function parseBudgetLayout(v: unknown): BudgetLayout | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as { order?: unknown; hidden?: unknown };
  if (!Array.isArray(o.order)) return null;
  const order = [...new Set([...o.order.filter(isCard), ...BUDGET_CARDS])];
  const hidden = Array.isArray(o.hidden) ? o.hidden : [];
  return { order, hidden: order.filter((c) => hidden.includes(c)) };
}
