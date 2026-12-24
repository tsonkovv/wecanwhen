"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { BudgetFields, draftFrom, readDraft, type BudgetDraft } from "@/components/app/BudgetFields";
import { FormSheet } from "@/components/ui/FormSheet";
import type { BudgetCategory } from "@/lib/domain/budget";
import type { Currency } from "@/lib/domain/money";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { actions, type Space } from "@/lib/store";

/** Editing the budget: a sheet with a line per category and a ring that follows the typing. */
export function BudgetSheet({ sp, currency, saved, isOpen, onClose }: { sp: Space; currency: Currency; saved: { monthlyMinor: number; categories?: BudgetCategory[] } | undefined; isOpen: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<BudgetDraft>(() => draftFrom(saved?.categories, saved?.monthlyMinor ?? 0, sp.kind));
  // A fresh draft each time it opens (while rendering, not in an effect).
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) setDraft(draftFrom(saved?.categories, saved?.monthlyMinor ?? 0, sp.kind));
  }
  const read = readDraft(draft);
  const people = sp.members.length || 1;
  const save = () => {
    if (!read.ok) return; // the line shows what can't be read
    try {
      actions.setBudget(sp.id, currency, read.monthlyMinor, read.categories);
      haptic("success");
    } catch { return; }
    onClose();
  };
  return (
    <FormSheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} label={tr("Monthly budget")} height="capped" padding={4}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <VStack gap={5}>
          <VStack gap={0.5}>
            <Heading level={2}>{tr("Monthly budget")}</Heading>
            <Text color="secondary" textWrap="pretty">{people > 1 ? tr("{space}, shared by {n}. Put in what each thing costs in a month; the total adds itself up.", { space: spaceLabel(sp), n: people }) : tr("{space}. Put in what each thing costs in a month; the total adds itself up.", { space: spaceLabel(sp) })}</Text>
          </VStack>
          <BudgetFields value={draft} onChange={setDraft} currency={currency} people={people} kind={sp.kind} />
          <Button type="submit" variant="primary" size="lg" width="100%" label={read.ok && read.monthlyMinor === 0 && saved?.monthlyMinor ? tr("Remove budget") : tr("Save budget")} isDisabled={!read.ok || (read.monthlyMinor === 0 && !saved?.monthlyMinor)} />
        </VStack>
      </form>
    </FormSheet>
  );
}
