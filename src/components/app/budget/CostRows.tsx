"use client";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { Swatch } from "@/components/app/BudgetChart";
import { OnlyHere } from "@/components/app/OnlyHere";
import { glyph } from "@/components/ui/glyph";
import { useSyncStatus } from "@/lib/cloud/sync";
import { fmtDateShort, todayISO } from "@/lib/dates";
import { costLine, OTHER_ID } from "@/lib/domain/budget";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { ME, type Expense } from "@/lib/store";
import type { BudgetRead } from "./read";

/** Costs as rows that open to change. `withDay`: say when, for a list that spans the month. */
export function CostRows({ b, costs, label, withDay = true }: { b: BudgetRead; costs: readonly Expense[]; label: string; withDay?: boolean }) {
  const add = useAdd();
  const { onlyHere } = useSyncStatus();
  const lines = b.m?.lines ?? [];
  const shared = b.sp.members.length > 1;
  return (
    <VStack gap={0} className="budget-recent" role="list" aria-label={label}>
      {costs.map((e) => {
        // A treat from someone else keeps its price to itself; it is in the cost if you open it.
        const quiet = COSTS_TOGETHER && e.treat && e.paidBy !== ME;
        const amount = b.fmt(e.totalMinor);
        const under = [shared ? b.person(e.paidBy) : "", withDay ? (e.date === todayISO() ? tr("Today") : fmtDateShort(e.date)) : ""].filter(Boolean).join(" · ");
        const about = under && <Text type="supporting" color="secondary">{under}</Text>;
        const isHere = onlyHere.includes(e.id);
        const change = quiet ? tr("Change {title}", { title: e.title }) : tr("Change {title}, {amount}", { title: e.title, amount });
        return (
          <span key={e.id} role="listitem">
            <button type="button" className="budget-recent-row" {...pressable} aria-label={isHere ? `${change}. ${tr("Only on this device")}` : change} onClick={() => { haptic("tap"); add("expense", { spaceId: b.sp.id, expenseId: e.id, stay: true }); }}>
              {lines.length > 0 && <Swatch hue={b.hueOf(costLine(e, lines) ?? OTHER_ID)} />}
              <VStack gap={0} className="budget-recent-what">
                <Text weight="semibold" className="budget-recent-title">{e.title}</Text>
                {isHere ? <OnlyHere>{about}</OnlyHere> : about}
              </VStack>
              {quiet ? <Icon icon={glyph("heart")} color="secondary" /> : <Text weight="semibold" hasTabularNumbers>{amount}</Text>}
            </button>
          </span>
        );
      })}
    </VStack>
  );
}
