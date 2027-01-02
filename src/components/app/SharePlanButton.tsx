"use client";
/** A plan's invitation card for the group chat (WCW-055): opens it to look at first, then the phone's share sheet (WCW-256). */
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { glyph } from "@/components/ui/glyph";
import { haptic } from "@/lib/prefs";
import { openPlanCard } from "@/lib/shareCards";
import type { CalEvent } from "@/lib/store";
import { tr, useI18n } from "@/lib/i18n";

export function SharePlanButton({ event, variant = "secondary", width }: { event: CalEvent; variant?: "primary" | "secondary"; width?: "100%" }) {
  useI18n();
  return <Button variant={variant} width={width} label={tr("Share the plan")} icon={<Icon icon={glyph("share")} />} onClick={() => { haptic("tap"); openPlanCard(event.id); }} />;
}
