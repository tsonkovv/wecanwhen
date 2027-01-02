import { hour12 } from "./prefs";
import { formatLocale, tr } from "./i18n";

/** Local-calendar helpers. Dates as "YYYY-MM-DD" in the device's time zone; instants as epoch ms. */

export const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Start of the week containing `iso`; `first` is 0 = Sunday, 1 = Monday (default), 6 = Saturday. */
export function startOfWeek(iso: string, first = 1): string {
  const d = parseISODate(iso);
  const dow = (d.getDay() - first + 7) % 7;
  d.setDate(d.getDate() - dow);
  return toISODate(d);
}

export function weekDays(startIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startIso, i));
}

/**
 * Local date + "HH:MM" → epoch ms (DST-correct via the platform's zone rules).
 * A wall-clock time the clocks skip (e.g. 02:30 on spring-forward night) resolves to the
 * first real instant after the jump, so a skipped time never lands later than it should.
 */
export function atLocal(iso: string, hhmm: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const t = new Date(y, m - 1, d, hh, mm).getTime();
  const shown = new Date(t);
  const skippedMin = (shown.getHours() * 60 + shown.getMinutes()) - (hh * 60 + mm);
  if (shown.getDate() !== d || skippedMin <= 0) return t;
  // The platform pushed the time forward by the gap: walk back to where the gap ends.
  const offset = shown.getTimezoneOffset();
  let gapEnd = t;
  for (let probe = t - 60_000; probe >= t - skippedMin * 60_000; probe -= 60_000) {
    if (new Date(probe).getTimezoneOffset() !== offset) break;
    gapEnd = probe;
  }
  return gapEnd;
}

/** Local day bounds as instants (23 or 25 h on DST days). */
export function dayBounds(iso: string) {
  return { rangeStart: atLocal(iso, "00:00"), rangeEnd: atLocal(addDays(iso, 1), "00:00") };
}

/** A plan of whole days from another day on: as many days as it had. */
export function daysFrom(iso: string, plan: { start: number; end: number }) {
  const days = Math.max(1, Math.round((plan.end - plan.start) / 86_400_000));
  return { start: atLocal(iso, "00:00"), end: atLocal(addDays(iso, days), "00:00") };
}

const minutesOf = (hhmm: string) => {
  const [hh, mm] = hhmm.split(":").map(Number);
  return hh * 60 + mm;
};

/**
 * End time ≤ start time on the wall clock means the interval runs past midnight (overnight shift).
 * Decided on the wall clock, not on instants: on spring-forward night "02:00–03:00" has no real time
 * and comes back empty (start === end), instead of being read as overnight and growing to 24 h.
 */
export function intervalFrom(iso: string, from: string, to: string) {
  const start = atLocal(iso, from);
  const overnight = minutesOf(to) <= minutesOf(from);
  const end = atLocal(overnight ? addDays(iso, 1) : iso, to);
  return { start, end };
}

/** Hours: from an evening into the next morning, not a whole day somebody got by moving only one end. */
export const LONGEST_NIGHT = 16;

/**
 * The hours of a saved plan after a change in its form (WCW-251). The form has one day, a start and an end, so a
 * plan that runs over midnight keeps the day it ends on: a night for as long as that makes a night, one of a day
 * and more always (the form says then until when). Undefined where the start and the end are read as usual.
 */
export function movedPlan(was: { start: number; end: number }, iso: string, from: string, to: string) {
  const nights = Math.round((Date.parse(isoFromMs(was.end)) - Date.parse(isoFromMs(was.start))) / 86_400_000);
  if (!nights) return undefined;
  const start = atLocal(iso, from), end = atLocal(addDays(iso, nights), to);
  const had = (was.end - was.start) / 3_600_000, has = (end - start) / 3_600_000;
  return had >= 24 || (has < 24 && has <= Math.max(LONGEST_NIGHT, had + 4)) ? { start, end } : undefined;
}

/**
 * The day of a start picked for hours that are offered (WCW-251): 0:30 for an evening that is free until 6:00 is
 * after midnight, not the night before. One a little before the offered hours stays on their day, unless it is over
 * by `now` and still ahead on the next one, or it is in the small hours: a day that is free from 6:00 to 6:00 ends
 * with them (WCW-253).
 * `at`: the start that was suggested, which can lie well inside them.
 */
export function dayInside(w: { start: number; end: number }, from: string, at = w.start, now = 0): string {
  const iso = isoFromMs(at), next = addDays(iso, 1), first = atLocal(iso, from);
  return (w.start - first > 6 * 3_600_000 || first < (from < "06:00" ? w.start : Math.min(now, w.start))) && atLocal(next, from) < w.end ? next : iso;
}

/**
 * The same with a start that was suggested: `offered` keeps its own day, also the golden hour on the morning after. Any
 * other one is looked for from the evening the sheet names: 20:00 was saved a day late, outside the free time (WCW-254).
 * Outside of it on both days, a little past that morning is meant, not the day before.
 */
export function dayPicked(w: { start: number; end: number }, from: string, offered: number, now = 0): string {
  const its = isoFromMs(offered);
  if (from === hhmmFromMs(offered)) return dayInside(w, from, offered, now);
  const iso = dayInside(w, from, w.start, now), before = w.start - atLocal(iso, from);
  return its > iso && before > 0 && atLocal(its, from) - w.end < before ? its : iso;
}

/** An end no plan can have: at or before its start, unless it is the small hours after it. The same for every plan form (WCW-251). */
export const endsTooEarly = (from: string, to: string) => to <= from && (from < "06:00" || to >= "06:00");

/** Dates follow the app language (./i18n), in the phone's regional style when it matches. */
const L = () => formatLocale();

/** Clock follows the locale unless the person picked 12 h or 24 h in Settings. */
export const fmtTime = (ms: number) =>
  new Intl.DateTimeFormat(L(), { hour: "numeric", minute: "2-digit", hour12: hour12() }).format(ms);
/** The clock fmtTime writes in, for the fields where a time is picked: 18:00 in one and 6 PM in the other read like two times (WCW-249). */
export const clockFormat = (): "12h" | "24h" =>
  new Intl.DateTimeFormat(L(), { hour: "numeric", hour12: hour12() }).resolvedOptions().hour12 ? "12h" : "24h";
/** fmtTime for tight rows: "6 PM" instead of "6:00 PM"; a 24-hour clock keeps "18:00". */
export const fmtTimeShort = (ms: number) => fmtTime(ms).replace(/:00(?=\s)/, "");
/**
 * "9 AM–6 PM" that never breaks inside: spaces become no-break, the dash is glued with
 * word joiners. A title then wraps after its " · ", not in the middle of the range.
 */
export const fmtTimeRange = (a: number, b: number, short = false) => {
  const f = short ? fmtTimeShort : fmtTime;
  return `${f(a)}\u2060–\u2060${f(b)}`.replace(/ /g, "\u00a0");
};
export const fmtDayShort = (ms: number) =>
  new Intl.DateTimeFormat(L(), { weekday: "short", day: "numeric", month: "short" }).format(ms);
/** A time that runs past the night it starts in, so that its last hour alone reads like tonight's (WCW-252). */
export const isPastNight = (a: number, b: number) => isoFromMs(a - 6 * 3_600_000) !== isoFromMs(b - 6 * 3_600_000 - 1);
/** "Sun 22:00": an hour on another day, with the date once a weekday could be two. */
export const fmtDayTime = (ms: number, from: number) =>
  `${ms - from < 6 * 86_400_000 ? fmtWeekdayShort(isoFromMs(ms)) : fmtDayShort(ms)} ${fmtTime(ms)}`.replace(/ /g, "\u00a0");
export const fmtDateLong = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "long", day: "numeric", month: "long" }).format(parseISODate(iso));
/** "Wednesday 23 Dec": a day as a title, short enough to share its line with a button (WCW-220). */
export const fmtDayTitle = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "long", day: "numeric", month: "short" }).format(parseISODate(iso));
/**
 * "26 December": a date after "until" ("Works until {date}"). No weekday, because Czech and
 * Polish put a weekday after "do" in another case ("do soboty", not "do sobota") and a
 * template can't decline it; the day and month read right there (fix batch 2026-12-20).
 */
export const fmtDateUntil = (iso: string) =>
  new Intl.DateTimeFormat(L(), { day: "numeric", month: "long" }).format(parseISODate(iso));
export const fmtDateShort = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "short", day: "numeric", month: "short" }).format(parseISODate(iso));
/** "14 Mar", and "14 Mar 2028" when it isn't this year: a date months or years away (WCW-224). */
export const fmtFarDate = (iso: string, today: string) =>
  new Intl.DateTimeFormat(L(), { day: "numeric", month: "short", ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) }).format(parseISODate(iso));
/** "31 March 2027": a date where the year matters, like the end of an offer. */
export const fmtDateWithYear = (iso: string) =>
  new Intl.DateTimeFormat(L(), { day: "numeric", month: "long", year: "numeric" }).format(parseISODate(iso));
/** "Sat": a day within the coming week. */
export const fmtWeekdayShort = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "short" }).format(parseISODate(iso));
export const fmtWeekdayNarrow = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "narrow" }).format(parseISODate(iso));
/** "21–27 Dec", "28 Dec – 3 Jan": what both ends share is said once, the way each language does it. */
export const fmtRange = (a: string, b: string) => {
  const f = new Intl.DateTimeFormat(L(), { day: "numeric", month: "short" });
  const [from, to] = [parseISODate(a), parseISODate(b)];
  // Over New Year the browser adds both years by itself, and a phone cut "28 Dec 2026 – 3 Jan 2027" off (WCW-249).
  return typeof f.formatRange === "function" && a.slice(0, 4) === b.slice(0, 4) ? f.formatRange(from, to) : `${f.format(from)} – ${f.format(to)}`;
};
/** "December 2026" for a "YYYY-MM"; a calendar's title needs no "г." / "р." after the year. */
export const fmtMonth = (month: string, locale = L()) => {
  const parts = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).formatToParts(parseISODate(`${month}-01`));
  return (parts[parts.length - 1].type === "literal" ? parts.slice(0, -1) : parts).map((x) => x.value).join("");
};
/** "2.5 h", in the app's language: Ukrainian and Bulgarian screens said "h" too (WCW-220). */
export const fmtHours = (ms: number) => tr("{h} h", { h: (Math.round((ms / 3_600_000) * 10) / 10).toLocaleString(L()) });
export const isoFromMs = (ms: number) => toISODate(new Date(ms));
export const hhmmFromMs = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/**
 * Part of the day for a greeting. Night owls and shift workers open the app after
 * midnight: until 4 AM it is still the evening, never "Good morning" at 00:20.
 */
export const dayPart = (h: number): "morning" | "afternoon" | "evening" => (h < 4 ? "evening" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening");
/** "Good morning, Ana." or "Good morning." with no name. */
export const greeting = (name = "") => {
  const part = dayPart(new Date().getHours());
  if (name) return part === "morning" ? tr("Good morning, {name}.", { name }) : part === "afternoon" ? tr("Good afternoon, {name}.", { name }) : tr("Good evening, {name}.", { name });
  return part === "morning" ? tr("Good morning.") : part === "afternoon" ? tr("Good afternoon.") : tr("Good evening.");
};
/** The three lines of an invitation's date stamp: "Sat", "19", "Dec". */
export const stampParts = (ms: number) => ({
  weekday: new Intl.DateTimeFormat(L(), { weekday: "short" }).format(ms),
  day: new Intl.DateTimeFormat(L(), { day: "numeric" }).format(ms),
  month: monthWord(ms),
});
/** "Dec". Bulgarian has only numbers for short months ("01"), which on a calendar page is no month: there it is "яну" (WCW-256). */
function monthWord(ms: number) {
  const as = (month: "short" | "long") => new Intl.DateTimeFormat(L(), { month }).format(ms).replace(/\.$/, "");
  return /\d/.test(as("short")) ? as("long").slice(0, 3) : as("short");
}
