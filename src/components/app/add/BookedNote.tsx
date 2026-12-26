"use client";
import { Banner } from "@astryxdesign/core/Banner";
import { metaLine } from "@/components/ui/MetaLine";
import { fmtTimeRange } from "@/lib/dates";
import { tr, trn } from "@/lib/i18n";
import type { CalEvent } from "@/lib/store";

/** Two plans at once are sometimes meant (a film during a long dinner), so this says it and leaves the choice (WCW-247). */
export function BookedNote({ plans }: { plans: CalEvent[] }) {
  if (!plans.length) return null;
  const [first, ...more] = plans;
  return (
    <Banner
      status="warning"
      title={tr("There’s already a plan then")}
      description={metaLine([first.title, fmtTimeRange(first.start, first.end), more.length ? trn(more.length, "and {n} more", "and {n} more") : ""].filter(Boolean).join(" · "))}
      role="status"
      data-testid="booked-note"
    />
  );
}
