"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { BudgetFields, draftFrom, readDraft, type BudgetDraft } from "@/components/app/BudgetFields";
import { FormSheet } from "@/components/ui/FormSheet";
import { useUndoToast } from "@/components/ui/kit";
import { SheetHead } from "@/components/ui/SheetHead";
import type { Currency } from "@/lib/domain/money";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { actions, type Budget, type Space } from "@/lib/store";

/** Editing the budget: a sheet with a line per category and a ring that follows the typing. */
export function BudgetSheet({ sp, currency, saved, isOpen, onClose, onFirst }: { sp: Space; currency: Currency; saved: Budget | undefined; isOpen: boolean; onClose: () => void; /** a budget with categories was set where there was none */ onFirst?: () => void }) {
  const undo = useUndoToast();
  const [draft, setDraft] = useState<BudgetDraft>(() => draftFrom(saved?.categories, saved?.monthlyMinor ?? 0, sp.kind));
  // A fresh draft each time it opens (while rendering, not in an effect).
  const [wasOpen, setWasOpen] = useState(isOpen);
  const [opened, setOpened] = useState(saved);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    setOpened(saved);
    if (isOpen) setDraft(draftFrom(saved?.categories, saved?.monthlyMinor ?? 0, sp.kind));
  }
  const read = readDraft(draft);
  const people = sp.members.length || 1;
  const save = () => {
    if (!read.ok) return; // the line shows what can't be read
    try {
      actions.setBudget(sp.id, currency, read.monthlyMinor, read.categories, opened);
      haptic("success");
    } catch { return; }
    onClose();
    if (!saved && read.monthlyMinor && read.categories.length) onFirst?.();
    if (saved && !read.monthlyMinor) undo(tr("Budget removed"), () => actions.restoreBudget(saved));
  };
  return (
    <FormSheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} label={tr("Monthly budget")} height="capped" padding={4}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <VStack gap={5}>
          <SheetHead title={tr("Monthly budget")} onClose={onClose}>
            <Text color="secondary" textWrap="pretty">{people > 1 ? tr("{space}, shared by {n}. Put in what each thing costs in a month; the total adds itself up.", { space: spaceLabel(sp), n: people }) : tr("{space}. Put in what each thing costs in a month; the total adds itself up.", { space: spaceLabel(sp) })}</Text>
          </SheetHead>
          <BudgetFields value={draft} onChange={setDraft} currency={currency} people={people} kind={sp.kind} />
          <Button type="submit" variant="primary" size="lg" width="100%" label={read.ok && read.monthlyMinor === 0 && saved?.monthlyMinor ? tr("Remove budget") : tr("Save budget")} isDisabled={!read.ok || (read.monthlyMinor === 0 && !saved?.monthlyMinor)} />
        </VStack>
      </form>
    </FormSheet>
  );
}
