import { goldenStart, recoveryAfter } from "./domain/recovery";
import { findCandidateWindows, type AvailabilityInterval } from "./domain/availability";
import { atLocal } from "./dates";
import { msg, tr, trc } from "./i18n";
import { segsOf, type Gap, type Seg } from "./timeline";

/**
 * The example on the Pro page (WCW-252): one works nights, one works days, on a Wednesday. Its hours
 * go through the same functions as a real day, so the picture can't promise what the app wouldn't show.
 * A fixed winter week: no clock change, the same picture all year. Labels are the names of painted
 * buttons ("Night", "Work"), as a Pro space shows them.
 */
const TUE = "2027-01-12", WED = "2027-01-13", THU = "2027-01-14";
type Entry = AvailabilityInterval & { label?: string };
const span = (d1: string, from: string, d2: string, to: string, status: "free" | "busy", label?: string): Entry => ({ start: atLocal(d1, from), end: atLocal(d2, to), status, ...(label ? { label } : {}) });

export interface ProExample {
  start: number;
  end: number;
  gaps: Gap[];
  rows: { key: string; name: string; segs: Seg[] }[];
  /** When the app would say to start. */
  best: number;
}

export function proExample(): ProExample {
  const start = atLocal(WED, "06:00"), end = atLocal(THU, "06:00");
  const nights = [
    span(TUE, "22:00", WED, "06:00", "busy", msg("Night")),
    span(WED, "06:00", WED, "14:00", "busy", msg("Sleep")),
    span(WED, "14:00", WED, "21:00", "free"),
    span(WED, "22:00", THU, "06:00", "busy", msg("Night")),
  ];
  const days = [span(WED, "08:00", WED, "16:00", "busy", msg("Work")), span(WED, "16:00", WED, "23:00", "free")];
  const hours = 2 * 3_600_000;
  const people = [{ participantId: "n", intervals: nights }, { participantId: "d", intervals: days }];
  const gaps = findCandidateWindows(people, { rangeStart: start, rangeEnd: end, minDurationMs: hours, includePossible: false }).map((w) => ({ start: w.start, end: w.end }));
  const hourOf = (ms: number) => new Date(ms).getHours();
  const said = (list: Entry[]) => segsOf(list, start, end).map((g) => (g.label ? { ...g, label: tr(g.label) } : g));
  return {
    start, end, gaps,
    rows: [{ key: "n", name: trc("shift", "Nights"), segs: said(nights) }, { key: "d", name: trc("shift", "Days"), segs: said(days) }],
    best: goldenStart(gaps[0], hours, hourOf, recoveryAfter(nights, hourOf)).at,
  };
}
