"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { todayISO } from "@/lib/dates";
import { monthOf } from "@/lib/domain/budget";
import { costTotals } from "@/lib/domain/costs";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { balances, formatMoney, type Currency } from "@/lib/domain/money";
import { formatLocale, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { ME, type Expense, type Settlement } from "@/lib/store";

/** The top of Costs and of Budget without Pro, free for everyone: the total, this month's part, and where you stand. */
export function CostsSummary({ expenses, settlements, alone, onSettle, settleHref }: { expenses: Expense[]; settlements: Settlement[]; alone: boolean; onSettle?: (c: Currency) => void; settleHref?: string }) {
  const loc = formatLocale();
  const totals = costTotals(expenses, monthOf(todayISO()));
  return (
    <Card padding={4} data-testid="costs-summary" data-list-top="">
      <VStack gap={3}>
        {totals.map((t) => {
          const fmt = (n: number) => formatMoney({ amountMinor: n, currency: t.currency }, loc);
          let mine: number | null = null;
          if (!alone) { try { mine = balances(t.currency, expenses, settlements).get(ME) ?? 0; } catch { /* a damaged split: the list still shows it */ } }
          return (
            <VStack key={t.currency} gap={1}>
              <Text type="label" color="secondary">{tr("Total")}</Text>
              <HStack gap={2} vAlign="end" justify="between" wrap="wrap">
                <Heading level={2} type="display-3"><RollingNumber value={fmt(t.allMinor)} /></Heading>
                <Text color="secondary" hasTabularNumbers>{tr("{amount} this month", { amount: fmt(t.monthMinor) })}</Text>
              </HStack>
              {mine !== null && (
                <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                  <Text weight="semibold" hasTabularNumbers>{mine === 0 ? tr("You’re even") : COSTS_TOGETHER ? (mine > 0 ? tr("You’re {amount} ahead", { amount: fmt(mine) }) : tr("{amount} evens out over the next costs", { amount: fmt(-mine) })) : mine > 0 ? tr("You get back {amount}", { amount: fmt(mine) }) : tr("You owe {amount}", { amount: fmt(-mine) })}</Text>
                  {/* Who pays whom is under the whole list of costs: one tap from the sum it is about (WCW-220). */}
                  {mine !== 0 && !COSTS_TOGETHER && <Button variant="secondary" size="md" label={tr("Settle up")} href={settleHref} onClick={() => { haptic("tap"); onSettle?.(t.currency); }} />}
                </HStack>
              )}
            </VStack>
          );
        })}
      </VStack>
    </Card>
  );
}
