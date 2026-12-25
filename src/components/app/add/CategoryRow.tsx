"use client";
import type { ReactNode } from "react";
import { hues, Swatch } from "@/components/app/BudgetChart";
import { categoryKey, OTHER_ID, type BudgetCategory } from "@/lib/domain/budget";
import { tr } from "@/lib/i18n";
import { ChipRow } from "./Chips";

/** The budget's categories as chips in its own order and colours, "Other" last. `value` is a line's id, OTHER_ID, or null for none yet; `onPick` gets what a cost keeps. */
export function CategoryRow({ lines, value, onPick, label = tr("Category"), isLabelShown = true, children }: {
  lines: readonly BudgetCategory[];
  value: string | null;
  onPick: (category: string) => void;
  label?: string;
  isLabelShown?: boolean;
  children?: ReactNode;
}) {
  const hue = hues(lines);
  return (
    <ChipRow
      label={label}
      isLabelShown={isLabelShown}
      chips={[...lines.map((c) => ({ value: c.id, label: c.name, icon: <Swatch hue={hue.get(c.id)} /> })), { value: OTHER_ID, label: tr("Other"), icon: <Swatch hue="other" /> }]}
      isPressed={(id) => id === value}
      onPress={(id) => { const line = lines.find((c) => c.id === id); onPick(line ? categoryKey(line) : OTHER_ID); }}
      description={children}
    />
  );
}
