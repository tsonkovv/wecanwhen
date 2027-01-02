/**
 * Free Together (WCW-032) at the wall clock: turns a link's blocks into real
 * instants in this device's time zone (DST-correct through ./dates), and names
 * days and windows for the result screen and the card.
 * Everyone in a link is assumed to share one time zone (v0).
 */
import { addDays, atLocal, fmtRange, isoFromMs, parseISODate } from "./dates";
import { PARTS, PART_HOURS, dayOf, daysOf, nextDayOf, partOf, windows, type Person, type Together, type Verdict, type Window } from "./domain/together";
import type { AvailabilityStatus } from "./domain/availability";
import type { LinkKind } from "./domain/togetherPath";
import { formatLocale, tr, trn } from "./i18n";
import { untilWords } from "./untilWords";

/** Dates follow the app language (./i18n), in the phone's regional style when it matches. */
const L = () => formatLocale();

/** Instant where a block starts or ends; "24:00"/"30:00" run into the next day. */
function at(date: string, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  const extra = Math.floor(h / 24);
  return atLocal(addDays(date, extra), `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
}

/** `days` = the link's grid rows (daysOf(t)). */
export function blockRange(days: string[], block: number): { start: number; end: number } {
  const [from, to] = PART_HOURS[partOf(block)];
  const date = days[dayOf(block)];
  return { start: at(date, from), end: at(date, to) };
}

/** Whether the link is about the seven days people call "this week": not the longer spans, and not a week that is still to come. */
export const isThisWeek = (t: Together, now: number): boolean => (t.span ?? "week") === "week" && t.week <= isoFromMs(now);

/** Which preview the link gets in the chat (WCW-263). `null`: this week, which is what /t has always asked about. */
export const linkKind = (t: Together, now: number): LinkKind | null =>
  t.people.length > 1 ? "result" : t.span === "weekends" ? "weekends" : isThisWeek(t, now) ? null : "days";

/** "2 Jan – 8 Jan": which days a link asks about. */
export function spanWords(days: string[]): string {
  return `${dayMonth(days[0])} – ${dayMonth(days[days.length - 1])}`;
}

/**
 * The days a shortcut marks, as they'd be said: "26 Dec – 1 Jan", "26–27 Dec, 1 Jan" (WCW-249). Weekends
 * a month long are one stretch from the first to the last.
 */
export function datesOf(days: string[], blocks: number[]): string {
  const on = days.filter((_, d) => blocks.some((i) => Math.floor(i / 4) === d));
  const runs: string[][] = [];
  for (const iso of on) {
    const run = runs[runs.length - 1];
    if (run && nextDayOf(run[run.length - 1], iso)) run.push(iso);
    else runs.push([iso]);
  }
  if (runs.length > 3) return fmtRange(on[0], on[on.length - 1]);
  return runs.map((r) => (r.length > 1 ? fmtRange(r[0], r[r.length - 1]) : dayMonth(r[0]))).join(", ");
}

/** A block is still worth offering while an hour of it is left, the shortest time Find time looks for. */
const LEFT_MS = 3_600_000;

/**
 * Blocks that are over on this phone's clock (WCW-247). A link lives for days and is opened late:
 * what has passed can't be picked, isn't anyone's best bet and never goes into a calendar.
 */
export const endedBlocks = (days: string[], now: number): boolean[] =>
  Array.from({ length: days.length * 4 }, (_, i) => blockRange(days, i).end - now < LEFT_MS);

/** The link as it counts now: everyone's times that are still to come. The link itself keeps them all. */
export function ahead(t: Together, now: number): Together {
  const ended = endedBlocks(daysOf(t), now);
  return { ...t, people: t.people.map((p) => ({ ...p, free: p.free.map((f, i) => f && !ended[i]) })) };
}

/**
 * How long a link works: the last day with a time somebody marked that is still ahead, null once all of
 * them have passed. The last day of its range says nothing about that (WCW-251).
 */
export function lastAhead(t: Together, now: number): string | null {
  const { people } = ahead(t, now);
  return daysOf(t).filter((_, d) => people.some((p) => PARTS.some((_, k) => p.free[d * PARTS.length + k]))).pop() ?? null;
}

/** Whether the last marked time ahead is an evening or a night: only then a link works "until tonight" on its last day (WCW-251). */
export const endsTonight = (t: Together, now: number): boolean =>
  Math.max(...ahead(t, now).people.map((p) => p.free.lastIndexOf(true))) % PARTS.length >= 2;

/** Which day it still is for a link: the night after a day belongs to it until five, as long as it is offered (WCW-251). */
export const nightDay = (now: number): string => addDays(isoFromMs(now), new Date(now).getHours() < 5 ? -1 : 0);

/** How far off a window is. A night is named after the evening before it, so the one that starts at midnight is tonight's, not tomorrow's (WCW-251). */
export const untilWindow = (days: string[], w: Window, now: number): string =>
  untilWords(blockRange(days, w.first).start, now, addDays(isoFromMs(now), partOf(w.first) === "late night" ? 1 : 0));

/** A shared window as instants. One that is running starts at the next quarter hour, not back when it began. */
export function windowTimes(days: string[], w: Window, now: number): { start: number; end: number } {
  const QUARTER = 15 * 60_000;
  const start = blockRange(days, w.first).start;
  return { start: start < now ? Math.ceil(now / QUARTER) * QUARTER : start, end: blockRange(days, w.last).end };
}

/**
 * The two hours a free time becomes in somebody's own calendar (WCW-252): six in the evening where that fits, else ten
 * in the morning, else from when it starts. All of a free day used to go in, from six in the morning to midnight.
 */
export function planTimes(days: string[], w: Window, now: number): { start: number; end: number } {
  const HOURS = 2 * 3_600_000;
  const { start, end } = windowTimes(days, w, now);
  const from = ["18:00", "10:00"].map((t) => at(days[dayOf(w.first)], t)).find((t) => t >= start && t + HOURS <= end) ?? start;
  return { start: from, end: Math.min(end, from + HOURS) };
}

/** Whether a stretch runs over 3 at night: a link's busy night is always two halves (personIntervals). */
const overThree = (a: { start: number; end: number }) => {
  const d = new Date(a.start);
  if (d.getHours() >= 3) d.setDate(d.getDate() + 1);
  return d.setHours(3, 0, 0, 0) < a.end;
};
/** Kept from a link: whole blocks without a name, the halves of a night included. Anything else somebody painted by the hour, or a whole day off from a calendar file (WCW-254). */
export const isFromLink = (a: { start: number; end: number; status: AvailabilityStatus; label?: string }) =>
  !a.label && !(a.status === "busy" && overThree(a)) && [a.start, a.end].every((ms) => { const d = new Date(ms); return [0, 3, 6, 12, 18].includes(d.getHours()) && !d.getMinutes(); });

/**
 * A later link with the same people (WCW-252): one person's times on its days, in place of the ones an earlier link left.
 * A day, from six in the morning to six the next, changes when it holds nothing yet or only what a link put there.
 * One that was painted by the hour stays as painted, and so does every other day.
 */
export function newerWeek<A extends { id: string; start: number; end: number; status: AvailabilityStatus; label?: string }>(old: A[], days: string[], person: Person): { gone: Set<string>; add: ReturnType<typeof personIntervals> } {
  const day = (iso: string) => ({ start: at(iso, "06:00"), end: at(iso, "30:00") });
  const whole = old.filter(isFromLink);
  const taken = days.map((iso) => {
    const { start, end } = day(iso);
    // A stretch belongs to the day it starts on; one that takes most of a day, like a holiday from midnight, to that day.
    if (old.some((a) => !isFromLink(a) && (Math.min(a.end, end) - Math.max(a.start, start) > 7 * 3_600_000 || (a.start >= start && a.start < end && new Date(a.start).getHours() >= 6)))) return false;
    const held = whole.reduce((n, a) => n + Math.max(0, Math.min(a.end, end) - Math.max(a.start, start)), 0);
    return !held || held >= end - start;
  });
  const its = days.filter((_, d) => taken[d]), spans = its.map(day);
  const hit = whole.filter((a) => spans.some((d) => a.start < d.end && a.end > d.start));
  // A stretch can run on into days that stay: there it is cut, not dropped.
  const without = (parts: { start: number; end: number }[], d: { start: number; end: number }) =>
    parts.flatMap(({ start, end }) => [{ start, end: Math.min(end, d.start) }, { start: Math.max(start, d.end), end }]).filter((p) => p.end > p.start);
  const rest = hit.flatMap((a) => spans.reduce(without, [{ start: a.start, end: a.end }]).map((p) => ({ ...p, status: a.status })));
  const free = person.free.filter((_, i) => taken[dayOf(i)]);
  const add = [...rest, ...personIntervals(its, { ...person, free })];
  // The same answer again changes nothing.
  const same = (a: A) => add.findIndex((x) => x.start === a.start && x.end === a.end && x.status === a.status);
  const gone = new Set<string>();
  for (const a of hit) { const i = same(a); if (i < 0) gone.add(a.id); else add.splice(i, 1); }
  return { gone, add };
}

/**
 * One person's week as availability: runs of free blocks become "free", runs of
 * unmarked blocks "busy" (they answered for the whole week, so unmarked is not unknown).
 * Back-to-back blocks of the same status are merged, except an unmarked late night:
 * that is sleep, not a shift, so it stays on its own, cut in two at 03:00. Merged into
 * the day around it, it read as a night shift and Find time took the next evening away
 * as "sleep after a night shift" (fix batch 2026-12-20, item 1).
 */
export function personIntervals(days: string[], person: Person): { start: number; end: number; status: AvailabilityStatus }[] {
  const out: { start: number; end: number; status: AvailabilityStatus; night?: true }[] = [];
  const push = (start: number, end: number, status: AvailabilityStatus, night?: true) => {
    if (!(end > start)) return;
    const last = out[out.length - 1];
    if (last && last.status === status && last.end === start && !night && !last.night) last.end = end;
    else out.push(night ? { start, end, status, night } : { start, end, status });
  };
  for (let i = 0; i < days.length * 4; i++) {
    const status: AvailabilityStatus = person.free[i] ? "free" : "busy";
    const { start, end } = blockRange(days, i);
    if (status === "busy" && partOf(i) === "late night") {
      const three = Math.min(Math.max(at(days[dayOf(i)], "27:00"), start), end);
      push(start, three, status, true);
      push(three, end, status, true);
    } else push(start, end, status);
  }
  return out.map(({ start, end, status }) => ({ start, end, status }));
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
export function verdictText(v: Verdict, thisWeek: boolean): string {
  // Longer spans (WCW-144) and a week still to come (WCW-248) drop "this week".
  if (!thisWeek) {
    switch (v.kind) {
      case "none": return tr("No time together on these days");
      case "all-week": return tr("Free the whole time. Suspicious.");
      case "evenings": return v.count === 1 ? tr("One evening together") : trn(v.count, "{n} evening together", "{n} evenings together");
      case "some": return v.count === 1 ? tr("One time slot together") : trn(v.count, "{n} time slot together", "{n} time slots together");
    }
  }
  switch (v.kind) {
    case "solo": return tr("Waiting for the others");
    case "none": return tr("No time together this week");
    case "all-week": return tr("Free all week. Suspicious.");
    case "nights-only": return v.count === 1 ? tr("One night together. Night owls only.") : trn(v.count, "{n} night together. Night owls only.", "{n} nights together. Night owls only.");
    case "evenings": return v.count === 1 ? tr("One evening together this week") : trn(v.count, "{n} evening together this week", "{n} evenings together this week");
    default: return v.count === 1 ? tr("One time slot together this week") : trn(v.count, "{n} time slot together this week", "{n} time slots together this week");
  }
}

/** "Thu evening", "Fri evening → night", "Sat morning → evening". A late night is named after the evening before it. */
export function windowLabel(days: string[], w: Window, now?: number): string {
  // Past one week a weekday alone is ambiguous, so the date comes with it (WCW-144). In a week that is still
  // to come it is too: "Sun evening" would be tomorrow, not the Sunday after (WCW-251).
  const dated = days.length > 7 || (now !== undefined && days[0] > isoFromMs(now));
  // Within a week the weekday is written out outside English: short Czech/Polish ones read as
  // words ("po večer" = "after evening"), so "pondělí večer" (fix batch 2026-12-20, item 5).
  const one = (iso: string) => (L().startsWith("en") ? weekdayShort(iso) : weekdayLong(iso));
  const name = (iso: string) => (dated ? `${weekdayShort(iso)} ${dayMonth(iso)}` : one(iso));
  const day = name(days[dayOf(w.first)]);
  if (w.first === w.last) return `${day} ${partLabel(w.first)}`;
  const endDay = dayOf(w.last) === dayOf(w.first) ? "" : `${name(days[dayOf(w.last)])} `;
  return `${day} ${partLabel(w.first)} → ${endDay}${partLabel(w.last)}`;
}

/** Up to `max` shared windows, longest first, for the result list. */
export function topWindows(shared: boolean[], max = 3, days?: string[]): Window[] {
  return windows(shared, days).sort((a, b) => b.blocks - a.blocks || a.first - b.first).slice(0, max);
}

/** Names as the card shows them: "Alex & Sam", "Alex, Sam & Robin", "Alex, Sam + 3". */
export function namesLine(t: Together, initialsOnly = false): string {
  const ns = t.people.map((p) => (initialsOnly ? `${[...p.name][0]?.toUpperCase() ?? "?"}.` : p.name));
  if (ns.length <= 1) return ns[0] ?? "";
  if (ns.length <= 3) return `${ns.slice(0, -1).join(", ")} & ${ns[ns.length - 1]}`;
  return `${ns.slice(0, 2).join(", ")} + ${ns.length - 2}`;
}

