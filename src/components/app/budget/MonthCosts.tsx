"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { costsIn } from "@/lib/domain/budgetInsights";
import { tr, trn } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { CostRows } from "./CostRows";
import type { BudgetRead } from "./read";

const FIRST = 6;

/** The month's costs, newest or biggest first; a tap opens one to change. */
export function MonthCosts({ b }: { b: BudgetRead }) {
  const [order, setOrder] = useState("newest");
  const [all, setAll] = useState(false);
  const costs = costsIn(b.costs, b.currency, b.m!.month);
  const sorted = order === "biggest" ? [...costs].sort((x, y) => y.totalMinor - x.totalMinor) : costs;
  const shown = all || sorted.length <= FIRST + 1 ? sorted : sorted.slice(0, FIRST);
  return (
    <VStack gap={3} data-testid="budget-costs">
      {costs.length > 2 && <FitSegmented label={tr("Order")} value={order} onChange={(v) => { haptic("tap"); setOrder(v); }} options={[{ value: "newest", label: tr("Newest") }, { value: "biggest", label: tr("Biggest") }]} />}
      <Card padding={0} className="budget-costs-card"><CostRows b={b} costs={shown} label={tr("Costs")} /></Card>
      {shown.length < sorted.length && <HStack className="edge-start"><Button variant="ghost" label={trn(sorted.length - shown.length, "Show {n} more", "Show {n} more")} onClick={() => { haptic("tap"); setAll(true); }} /></HStack>}
    </VStack>
  );
}
