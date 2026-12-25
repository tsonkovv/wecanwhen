"use client";
import { useState } from "react";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CategoryRow } from "@/components/app/add/CategoryRow";
import { costLine, OTHER_ID } from "@/lib/domain/budget";
import { tr } from "@/lib/i18n";
import { actions, type Expense } from "@/lib/store";
import { CostRows } from "./CostRows";
import type { BudgetRead } from "./read";

/** Costs in no category, each with the categories under it (WCW-227): one tap sorts it. It stays in view after that, so a wrong tap is put right where it happened. */
export function SortCosts({ b, costs }: { b: BudgetRead; costs: readonly Expense[] }) {
  const [sorted, setSorted] = useState<string[]>([]);
  const lines = b.m?.lines ?? [];
  const shown = b.costs.filter((e) => sorted.includes(e.id) || costs.some((x) => x.id === e.id)).sort((x, y) => y.date.localeCompare(x.date));
  return (
    <VStack gap={4}>
      <Text color="secondary">{tr("Tap where each one belongs.")}</Text>
      {shown.map((e) => (
        <VStack key={e.id} gap={2}>
          <CostRows b={b} costs={[e]} label={e.title} />
          <CategoryRow lines={lines} label={tr("Category for {title}", { title: e.title })} isLabelShown={false} value={costLine(e, lines) ?? OTHER_ID} onPick={(key) => { setSorted((ids) => [...ids, e.id]); actions.sortExpense(e.id, key); }} />
        </VStack>
      ))}
    </VStack>
  );
}
