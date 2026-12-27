"use client";
/**
 * One tap after a plan is confirmed: the "It's a plan" card goes into the group
 * chat through the phone's share sheet (or downloads on a computer). WCW-055.
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { glyph } from "@/components/ui/glyph";
import { showToast } from "@/components/ui/toast";
import { fmtTime } from "@/lib/dates";
import { cardPeople, shareText } from "@/lib/planCardText";
import { haptic } from "@/lib/prefs";
import { getState, ME, memberName, spaceById, type CalEvent } from "@/lib/store";
import { formatLocale, tr, useI18n } from "@/lib/i18n";

function when(ev: CalEvent) {
  const lang = formatLocale();
  const day = new Intl.DateTimeFormat(lang, { weekday: "long" }).format(ev.start);
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "long" }).format(ev.start);
  const time = ev.allDay ? tr("All day") : `${fmtTime(ev.start)}–${fmtTime(ev.end)}`;
  return { day, date, time };
}

/** Makes the card and hands it to the share sheet: from the button below, and from the message after a plan was moved (WCW-252). */
export async function sharePlan(event: CalEvent): Promise<void> {
  haptic("tap");
  try {
    const s = getState();
    const sp = spaceById(s, event.spaceId);
    const members = (sp?.members ?? []).map((m) => ({ id: m.id, name: m.id === ME ? s.profile.name : memberName(s, m.id) }));
    const w = when(event);
    const { sharePlanCard } = await import("@/lib/planCard");
    const how = await sharePlanCard(
      { title: event.title, ...w, space: sp?.name ?? "", people: cardPeople(members, event.rsvp), me: ME },
      shareText(event.title, event.allDay ? `${w.day} ${w.date}` : `${w.day} ${w.date}, ${fmtTime(event.start)}`),
    );
    if (how === "saved") showToast({ body: tr("Picture saved. Drop it in the group chat.") });
  } catch {
    showToast({ body: tr("Couldn’t make the picture on this device.") });
  }
}

export function SharePlanButton({ event, variant = "secondary", width }: { event: CalEvent; variant?: "primary" | "secondary"; width?: "100%" }) {
  useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant={variant}
      width={width}
      label={tr("Share the plan")}
      icon={<Icon icon={glyph("share")} />}
      isLoading={busy}
      onClick={async () => {
        setBusy(true);
        await sharePlan(event);
        setBusy(false);
      }}
    />
  );
}
