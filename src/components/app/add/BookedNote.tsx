"use client";
import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/VStack";
import { metaLine } from "@/components/ui/MetaLine";
import { fmtRange, fmtTimeRange, isoFromMs } from "@/lib/dates";
import { tr, trc, trn } from "@/lib/i18n";
import type { Busy } from "@/lib/plan";
import { ME, memberName, type CalEvent, type State } from "@/lib/store";

/** "Sam 9:00–18:00, You 12:00–13:00": whose busy hours, for the note here and for the clash card. Names stay as they are, in every language. */
export const busyText = (s: State, busy: Busy[]) =>
  busy.map((b) => `${b.memberId === ME ? trc("person", "You") : memberName(s, b.memberId)}\u00a0${b.end - b.start >= 86_400_000 ? fmtRange(isoFromMs(b.start), isoFromMs(b.end - 1)) : fmtTimeRange(b.start, b.end)}`).join(", ");

/**
 * What is in the way of a time that is about to be saved: another plan, or hours somebody is busy (WCW-252).
 * Both are sometimes meant (a film during a long dinner, an hour off work), so this says it and leaves the choice (WCW-247).
 */
export function BookedNote({ s, plans, busy }: { s: State; plans: CalEvent[]; busy: Busy[] }) {
  if (!plans.length && !busy.length) return null;
  const [first, ...more] = plans;
  return (
    <VStack gap={2} role="status">
      {first && (
        <Banner
          status="warning"
          title={tr("There’s already a plan then")}
          description={metaLine([first.title, fmtTimeRange(first.start, first.end), more.length ? trn(more.length, "and {n} more", "and {n} more") : ""].filter(Boolean).join(" · "))}
          data-testid="booked-note"
        />
      )}
      {busy.length > 0 && <Banner status="warning" title={tr("Busy then")} description={busyText(s, busy)} data-testid="busy-note" />}
    </VStack>
  );
}
