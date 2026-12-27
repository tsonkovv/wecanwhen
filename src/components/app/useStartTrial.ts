"use client";
import { useState } from "react";
import { useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { startTrial } from "@/lib/cloud/proExperiment";
import { useI18n } from "@/lib/i18n";
import { actions } from "@/lib/store";

/** Starting the free days of a space: the same payoff and the same words wherever it is tapped. */
export function useStartTrial(spaceId: string, space: string, days: number) {
  const { tr, trn } = useI18n();
  const toast = useUndoToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async (then?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await startTrial(spaceId);
      // What opens next shows the space that has Pro now, not the one that was open before (WCW-252).
      actions.setActiveSpace(spaceId);
      celebrate();
      toast(trn(days, "Pro is on in {space} for {n} day", "Pro is on in {space} for {n} days", { space }));
      then?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("The trial could not start. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, start };
}
