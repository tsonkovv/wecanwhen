/**
 * Free Together (WCW-032) at the wall clock: turns a link's blocks into real
 * instants in this device's time zone (DST-correct through ./dates), and names
 * days and windows for the result screen and the card.
 * Everyone in a link is assumed to share one time zone (v0).
 */
import { addDays, atLocal, parseISODate } from "./dates";
import { BLOCKS, PART_HOURS, dayOf, partOf, windows, type Person, type Together, type Verdict, type Window } from "./domain/together";
import type { AvailabilityStatus } from "./domain/availability";
import { formatLocale, tr, trn } from "./i18n";

/** Dates follow the app language (./i18n), in the phone's regional style when it matches. */
const L = () => formatLocale();

/** Instant where a block starts or ends; "24:00"/"30:00" run into the next day. */
function at(week: string, day: number, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  const extra = Math.floor(h / 24);
  return atLocal(addDays(week, day + extra), `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
}

export function blockRange(week: string, block: number): { start: number; end: number } {
  const [from, to] = PART_HOURS[partOf(block)];
  return { start: at(week, dayOf(block), from), end: at(week, dayOf(block), to) };
}

/**
 * One person's week as availability: runs of free blocks become "free", runs of
 * unmarked blocks "busy" (they answered for the whole week, so unmarked is not unknown).
 * Back-to-back blocks of the same status are merged.
 */
export function personIntervals(week: string, person: Person): { start: number; end: number; status: AvailabilityStatus }[] {
  const out: { start: number; end: number; status: AvailabilityStatus }[] = [];
  for (let i = 0; i < BLOCKS; i++) {
    const status: AvailabilityStatus = person.free[i] ? "free" : "busy";
    const { start, end } = blockRange(week, i);
    if (!(end > start)) continue;
    const last = out[out.length - 1];
    if (last && last.status === status && last.end === start) last.end = end;
    else out.push({ start, end, status });
  }
  return out;
}

export const dayDate = (week: string, day: number) => addDays(week, day);

export const weekdayShort = (iso: string) => new Intl.DateTimeFormat(L(), { weekday: "short" }).format(parseISODate(iso));
export const weekdayLong = (iso: string) => new Intl.DateTimeFormat(L(), { weekday: "long" }).format(parseISODate(iso));
export const dayMonth = (iso: string) => new Intl.DateTimeFormat(L(), { day: "numeric", month: "short" }).format(parseISODate(iso));

/** Part of a day in the app's language, lower case as it sits after a day name. */
const partLabel = (block: number) => {
  const p = partOf(block);
  return p === "morning" ? tr("morning") : p === "afternoon" ? tr("afternoon") : p === "evening" ? tr("evening") : tr("night");
};

/** The verdict's headline in the app's language (the domain keeps the English one for tests). */
export function verdictText(v: Verdict): string {
  switch (v.kind) {
    case "solo": return tr("Waiting for the others");
    case "none": return tr("Zero overlap. Send help.");
    case "all-week": return tr("Free all week. Suspicious.");
    case "nights-only": return v.count === 1 ? tr("One night together. Night owls only.") : trn(v.count, "{n} night together. Night owls only.", "{n} nights together. Night owls only.");
    case "evenings": return v.count === 1 ? tr("One evening together this week") : trn(v.count, "{n} evening together this week", "{n} evenings together this week");
    default: return v.count === 1 ? tr("One time slot together this week") : trn(v.count, "{n} time slot together this week", "{n} time slots together this week");
  }
}

/** "Thu evening", "Fri evening → night", "Sat morning → evening". A late night is named after the evening before it. */
export function windowLabel(week: string, w: Window): string {
  const day = weekdayShort(dayDate(week, dayOf(w.first)));
  if (w.first === w.last) return `${day} ${partLabel(w.first)}`;
  const endDay = dayOf(w.last) === dayOf(w.first) ? "" : `${weekdayShort(dayDate(week, dayOf(w.last)))} `;
  return `${day} ${partLabel(w.first)} → ${endDay}${partLabel(w.last)}`;
}

/** Up to `max` shared windows, longest first, for the result list. */
export function topWindows(shared: boolean[], max = 3): Window[] {
  return windows(shared).sort((a, b) => b.blocks - a.blocks || a.first - b.first).slice(0, max);
}

/** Names as the card shows them: "Alex & Sam", "Alex, Sam & Robin", "Alex, Sam + 3". */
export function namesLine(t: Together, initialsOnly = false): string {
  const ns = t.people.map((p) => (initialsOnly ? `${[...p.name][0]?.toUpperCase() ?? "?"}.` : p.name));
  if (ns.length <= 1) return ns[0] ?? "";
  if (ns.length <= 3) return `${ns.slice(0, -1).join(", ")} & ${ns[ns.length - 1]}`;
  return `${ns.slice(0, 2).join(", ")} + ${ns.length - 2}`;
}

