"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CategoryRow } from "@/components/app/add/CategoryRow";
import { fullText, NewCategoryButton, NewCategoryField, readNew, type NewCategory } from "@/components/app/add/NewCategory";
import { costLine, MAX_LINES, missingPresets, OTHER_ID, sameLine } from "@/lib/domain/budget";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { actions, type Expense } from "@/lib/store";
import { CostRows } from "./CostRows";
import type { BudgetRead } from "./read";

/** Costs in no category, each with the categories under it (WCW-227): one tap sorts it. It stays in view after that, so a wrong tap is put right where it happened. */
export function SortCosts({ b, costs }: { b: BudgetRead; costs: readonly Expense[] }) {
  const [sorted, setSorted] = useState<string[]>([]);
  // Where none of them fits (WCW-244): a new one stands with the others as soon as it is added.
  const [typed, setTyped] = useState<NewCategory | null>(null);
  const lines = b.m?.lines ?? [];
  const shown = b.costs.filter((e) => sorted.includes(e.id) || costs.some((x) => x.id === e.id)).sort((x, y) => y.date.localeCompare(x.date));
  const isFull = lines.length >= MAX_LINES;
  const asked = typed && readNew(typed, missingPresets(lines, b.sp.kind));
  const isThere = !!asked && !!sameLine(asked, lines); // it says so, instead of closing as if it had been added
  const add = () => {
    if (!asked || isThere) return;
    actions.addCategories(b.sp.id, [asked]);
    haptic("success");
    setTyped(null);
  };
  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
        <Text color="secondary">{tr("Tap where each one belongs.")}</Text>
        {!typed && <span className="no-shrink section-action"><NewCategoryButton onPress={() => setTyped({ name: "" })} /></span>}
      </HStack>
      {typed && (isFull ? <Text type="supporting" color="secondary" role="status" textWrap="pretty">{fullText()}</Text>
        : <NewCategoryField value={typed} onChange={setTyped} onClose={() => setTyped(null)} onEnter={add} lines={lines} kind={b.sp.kind} note={isThere ? tr("The budget has this one already.") : undefined} end={<Button variant="primary" label={tr("Add")} isDisabled={!asked || isThere} onClick={add} />} />)}
      {shown.map((e) => (
        <VStack key={e.id} gap={2}>
          <CostRows b={b} costs={[e]} label={e.title} />
          <CategoryRow lines={lines} label={tr("Category for {title}", { title: e.title })} isLabelShown={false} value={costLine(e, lines) ?? OTHER_ID} onPick={(key) => { setSorted((ids) => [...ids, e.id]); actions.sortExpense(e.id, key); }} />
        </VStack>
      ))}
    </VStack>
  );
}
