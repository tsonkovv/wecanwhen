"use client";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { tr } from "@/lib/i18n";
import { sendNudge } from "@/lib/nudge";
import { haptic } from "@/lib/prefs";

/**
 * Asks somebody who has joined for their free times (WCW-252). Their days are theirs to mark, so where
 * those are missing the app offers this, the nudge polls have, instead of a form the server refuses.
 */
export function NudgeTimes({ name, variant = "primary", ...size }: { name: string; variant?: "primary" | "secondary"; size?: "md" | "lg"; width?: "100%" }) {
  const toast = useUndoToast();
  const nudge = async () => {
    haptic("tap");
    toast(await sendNudge(tr("When are you free? Mark your days in WeCanWhen so we can find time together."), "/app/find-time"));
  };
  return <Button variant={variant} label={tr("Nudge {name}", { name })} icon={<Icon icon={glyph("share")} />} onClick={nudge} {...size} />;
}
