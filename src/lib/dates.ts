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

/** Monday-based week start. */
export function startOfWeek(iso: string): string {
  const d = parseISODate(iso);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return toISODate(d);
}

export function weekDays(startIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startIso, i));
}

/** Local date + "HH:MM" → epoch ms (DST-correct via the platform's zone rules). */
export function atLocal(iso: string, hhmm: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

/** Local day bounds as instants (23 or 25 h on DST days). */
export function dayBounds(iso: string) {
  return { rangeStart: atLocal(iso, "00:00"), rangeEnd: atLocal(addDays(iso, 1), "00:00") };
}

/** End time ≤ start time means the interval runs past midnight (overnight shift). */
export function intervalFrom(iso: string, from: string, to: string) {
  const start = atLocal(iso, from);
  let end = atLocal(iso, to);
  if (end <= start) end = atLocal(addDays(iso, 1), to);
  return { start, end };
}

const L = () => (typeof navigator !== "undefined" ? navigator.language : "en-GB");

export const fmtTime = (ms: number) =>
  new Intl.DateTimeFormat(L(), { hour: "numeric", minute: "2-digit" }).format(ms);
export const fmtDayShort = (ms: number) =>
  new Intl.DateTimeFormat(L(), { weekday: "short", day: "numeric", month: "short" }).format(ms);
export const fmtDateLong = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "long", day: "numeric", month: "long" }).format(parseISODate(iso));
export const fmtDateShort = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "short", day: "numeric", month: "short" }).format(parseISODate(iso));
export const fmtWeekdayNarrow = (iso: string) =>
  new Intl.DateTimeFormat(L(), { weekday: "narrow" }).format(parseISODate(iso));
export const fmtRange = (a: string, b: string) => {
  const f = new Intl.DateTimeFormat(L(), { day: "numeric", month: "short" });
  return `${f.format(parseISODate(a))} – ${f.format(parseISODate(b))}`;
};
export const fmtHours = (ms: number) => {
  const h = Math.round((ms / 3_600_000) * 10) / 10;
  return `${h} h`;
};
export const isoFromMs = (ms: number) => toISODate(new Date(ms));
export const hhmmFromMs = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
