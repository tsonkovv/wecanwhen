"use client";
/**
 * A plan as its invitation card, to drop in the chat (WCW-256). You see the picture here first: an iPhone's own share
 * sheet shows only a file name for a picture that comes from a web page. It holds only what the plan says, and nothing
 * is uploaded.
 */
import { useCallback, useMemo } from "react";
import { ShareCardSheet, type CardLook } from "@/components/app/ShareCardSheet";
import type { CardSheetProps } from "@/components/app/ShareCards";
import { faceHue } from "@/lib/domain/faceHue";
import { useI18n } from "@/lib/i18n";
import { planAsks, planFaces, planWhen, shareText } from "@/lib/planCardText";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberAvatar, memberName, spaceById, useAppState, type State } from "@/lib/store";
import { useNow } from "@/lib/useNow";

function shownFor(s: State, planId: string, now: number) {
  const ev = s.events.find((e) => e.id === planId), sp = spaceById(s, ev?.spaceId);
  if (!ev || !sp) return null;
  const { ids, answered } = planFaces(s, ev);
  return {
    title: ev.title, start: ev.start, end: ev.end, allDay: ev.allDay, space: spaceLabel(sp), answered, asks: planAsks(s, ev, now), when: planWhen(ev),
    people: ids.map((id) => ({ name: memberName(s, id), avatar: memberAvatar(s, id), hue: faceHue(s.spaces, ME, id) })),
  };
}

export function PlanCardSheet({ of: { planId }, isOpen, onClose }: CardSheetProps<{ planId: string }>) {
  const s = useAppState();
  const { tr } = useI18n();
  const clock = useNow();
  // Drawn again only when something on it changed, not with every change in the app.
  const now = JSON.stringify(s ? shownFor(s, planId, clock) : null);
  const shown = useMemo<ReturnType<typeof shownFor>>(() => JSON.parse(now), [now]);
  const draw = useCallback(async ({ dark, initialsOnly }: CardLook) => {
    if (!shown) throw new Error("no plan");
    const { planCardFile } = await import("@/lib/planCard");
    return planCardFile({ ...shown, dark, initialsOnly, line: shown.asks ? tr("Are you coming?") : undefined, stamp: shown.asks ? tr("Invitation") : tr("It’s a plan") });
  }, [shown, tr]);
  if (!shown) return null;
  return (
    <ShareCardSheet
      isOpen={isOpen}
      onClose={onClose}
      title={tr("Share the plan")}
      draw={draw}
      alt={() => tr("Card: {title}, {when}", { title: shown.title, when: shown.when })}
      isNameless={!shown.people.length}
      text={shareText(shown.title, shown.when, shown.asks)}
      note={shown.answered || !shown.people.length ? tr("Made on this phone. Only what the plan says: what, when and who said they’re going.") : tr("Made on this phone. Only what the plan says: what, when and who picked this time.")}
    />
  );
}
