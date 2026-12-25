"use client";
import { ArrangeCards, type CardLook } from "@/components/ui/ArrangeCards";
import { BUDGET_CARD_META, BUDGET_CARDS, BUDGET_LAYOUT, type BudgetCard } from "@/lib/budgetLayout";
import { tr } from "@/lib/i18n";
import { setPrefs, usePrefs } from "@/lib/prefs";

const LOOK: Record<BudgetCard, CardLook> = {
  lines: { icon: "layers", hue: "purple" },
  goals: { icon: "flag", hue: "green" },
  months: { icon: "poll", hue: "blue" },
  days: { icon: "calendar", hue: "orange" },
  people: { icon: "users", hue: "pink" },
  costs: { icon: "coins", hue: "yellow" },
};
const CARDS = Object.fromEntries(BUDGET_CARDS.map((c) => [c, { ...BUDGET_CARD_META[c], ...LOOK[c] }])) as Record<BudgetCard, { label: string; hint: string } & CardLook>;

/** Your own order for the cards on the Budget page, and which of them show (WCW-227). */
export function ArrangeBudget({ onDone }: { onDone: () => void }) {
  const { budgetLayout } = usePrefs();
  return (
    <ArrangeCards
      cards={CARDS}
      layout={budgetLayout ?? BUDGET_LAYOUT}
      isDefault={!budgetLayout}
      title={tr("Arrange this page")}
      intro={tr("Drag the cards into the order you check them. The month stays on top. Only you see this, and only on this device.")}
      on={{ title: tr("On this page"), label: tr("On this page, in order") }}
      off={tr("Not on this page")}
      empty={tr("Only the month is left")}
      onChange={(l) => setPrefs({ budgetLayout: l })}
      onReset={() => setPrefs({ budgetLayout: null })}
      onDone={onDone}
    />
  );
}
