"use client";
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { BALANCE_SCOPE } from "@/lib/costsText";
import { todayISO } from "@/lib/dates";
import { monthOf } from "@/lib/domain/budget";
import { costTotals, standing } from "@/lib/domain/costs";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { formatMoney, type Currency, type SettlementRecord } from "@/lib/domain/money";
import { formatLocale, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { ME, type Expense, type Settlement } from "@/lib/store";

/** The top of Costs and of Budget without Pro, free for everyone: the total, this month's part, and where you stand. */
export function CostsSummary({ expenses, settlements, alone, pay, onSettle, settleHref }: {
  expenses: Expense[];
  settlements: Settlement[];
  alone: boolean;
  /** Two people have one payment between them, so what to do about it stands next to the balance (WCW-226). */
  pay?: (x: SettlementRecord) => ReactNode;
  onSettle?: (c: Currency) => void;
  settleHref?: string;
}) {
  const loc = formatLocale();
  const totals = costTotals(expenses, monthOf(todayISO()));
  return (
    <Card padding={4} data-testid="costs-summary" data-list-top="">
      <VStack gap={3}>
        {totals.map((t) => {
          const fmt = (n: number) => formatMoney({ amountMinor: n, currency: t.currency }, loc);
          const now = alone ? null : standing(t.currency, expenses, settlements, ME);
          const paidOff = !!now?.settled && settlements.some((x) => x.currency === t.currency);
          return (
            <VStack key={t.currency} gap={1}>
              <Text type="label" color="secondary">{tr("Total")}</Text>
              <HStack gap={2} vAlign="end" justify="between" wrap="wrap">
                <Heading level={2} type="display-3"><RollingNumber value={fmt(t.allMinor)} /></Heading>
                <Text color="secondary" hasTabularNumbers>{tr("{amount} this month", { amount: fmt(t.monthMinor) })}</Text>
              </HStack>
              {now && (
                <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                  <HStack gap={1.5} vAlign="center">
                    {paidOff && <Icon icon={glyph("checkCircle")} color="success" />}
                    <Text weight="semibold" hasTabularNumbers>{paidOff ? tr("All settled up") : balanceText(now.mine, fmt)}</Text>
                  </HStack>
                  {/* Who pays whom in a bigger group is under the list of costs: one tap from the sum it is about (WCW-220). */}
                  {pay && now.payments[0] ? <HStack gap={1} vAlign="center">{pay(now.payments[0])}</HStack>
                    : now.mine !== 0 && !COSTS_TOGETHER && <Button variant="secondary" size="md" label={tr("Settle up")} href={settleHref} onClick={() => { haptic("tap"); onSettle?.(t.currency); }} />}
                </HStack>
              )}
              {pay && !!now?.mine && <Text type="supporting" color="secondary" className="balance-scope">{tr(BALANCE_SCOPE)}</Text>}
            </VStack>
          );
        })}
      </VStack>
    </Card>
  );
}

function balanceText(mine: number, fmt: (n: number) => string): string {
  if (mine === 0) return tr("You’re even");
  if (COSTS_TOGETHER) return mine > 0 ? tr("You’re {amount} ahead", { amount: fmt(mine) }) : tr("{amount} evens out over the next costs", { amount: fmt(-mine) });
  return mine > 0 ? tr("You get back {amount}", { amount: fmt(mine) }) : tr("You owe {amount}", { amount: fmt(-mine) });
}
