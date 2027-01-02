"use client";
import { useSize } from "@astryxdesign/core/SizeContext";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { onDemand } from "@/components/ui/onDemand";
import { tr } from "@/lib/i18n";

/** As tall as the field it stands in for, whichever size the field has there. */
const FieldToCome = () => (
  <>
    <Skeleton height={`var(--size-element-${useSize(undefined)})`} />
    <span className="sr-only" role="status">{tr("Loading…")}</span>
  </>
);

/**
 * The date field behind "Pick day" on Today, with its calendar: Today doesn't wait for it (WCW-269).
 *
 * For Today's own cards only. The Add form has the field from the start; were it to use this one too, the build would
 * write a second list of the files to fetch, without those the form brings. The page keeps whichever list comes first,
 * so with half a form loaded "Pick day" would never open (e2e/pick-day.cjs, "from another screen").
 */
export const DayField = onDemand(() => import("@astryxdesign/core/DateInput").then((m) => m.DateInput), <FieldToCome />);
