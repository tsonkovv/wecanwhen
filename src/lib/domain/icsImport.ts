/**
 * Busy times from a calendar file (.ics, RFC 5545), read on the device (WCW-041).
 *
 * Only when someone is busy is kept: start and end. Titles, places, people and
 * notes are never read into the result, so nothing private can leak into a
 * space. Events marked free (TRANSP:TRANSPARENT), cancelled events and all-day
 * events (birthdays, holidays) are skipped and counted, so the person can be told.
 *
 * Handles folded lines, UTC / named-zone / floating times, DURATION, EXDATE,
 * moved instances (RECURRENCE-ID) and the common repeat rules: DAILY, WEEKLY
 * (BYDAY), MONTHLY (BYMONTHDAY, or BYDAY like 2MO / -1FR or with BYSETPOS) and
 * YEARLY, with BYMONTH, INTERVAL, COUNT and UNTIL. A rule it doesn't understand
 * keeps only its first time, is counted as "unsupported", and the days it may
 * fall on are named as not read. No framework imports.
 */

export interface BusyInterval {
  start: number; // epoch ms, inclusive
  end: number; // epoch ms, exclusive
}

export interface IcsImportResult {
  /** Merged, sorted busy intervals clipped to the range. */
  busy: BusyInterval[];
  /** Events (series count once) that put at least one busy time in the range. */
  events: number;
  skippedAllDay: number;
  skippedFree: number;
  /** Repeating events whose rule wasn't understood (only their first time was used). */
  unsupportedRepeats: number;
}

export class IcsImportError extends Error {}

/** Limit on generated times per series, so a broken or hostile file can't hang the page. */
const MAX_STEPS = 20_000;
const DAY = 86_400_000;

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

interface CivilTime {
  y: number;
  m: number; // 1-12
  d: number;
  hh: number;
  mm: number;
  ss: number;
}

/** How a DATE-TIME is anchored: UTC, a named zone, or the device's own clock (floating). */
type Zone = { kind: "utc" } | { kind: "tz"; tz: string } | { kind: "local" };

interface RawEvent {
  props: Prop[];
}

/** Outlook writes Windows zone names; the most common ones mapped to IANA. */
const WINDOWS_ZONES: Record<string, string> = {
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "Romance Standard Time": "Europe/Paris",
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "E. Europe Standard Time": "Europe/Chisinau",
  "FLE Standard Time": "Europe/Kiev",
  "GTB Standard Time": "Europe/Bucharest",
  "Russian Standard Time": "Europe/Moscow",
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "India Standard Time": "Asia/Kolkata",
  "Tokyo Standard Time": "Asia/Tokyo",
  "China Standard Time": "Asia/Shanghai",
  "UTC": "UTC",
  "Coordinated Universal Time": "UTC",
};

// ---------------------------------------------------------------- lines and properties

function unfold(text: string): string[] {
  return text.replace(/\r\n|\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function parseProp(line: string): Prop | null {
  // NAME;PARAM=a;PARAM="b:c":VALUE  (a colon inside quotes is not the separator)
  let inQuote = false;
  let sep = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuote = !inQuote;
    else if (ch === ":" && !inQuote) {
      sep = i;
      break;
    }
  }
  if (sep < 0) return null;
  const head = line.slice(0, sep).split(";");
  const params: Record<string, string> = {};
  for (const p of head.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(sep + 1).trim() };
}

function readEvents(text: string): RawEvent[] {
  const lines = unfold(text);
  if (!lines.some((l) => l.trim().toUpperCase() === "BEGIN:VCALENDAR")) {
    throw new IcsImportError("This isn’t a calendar file. Export an .ics file from your calendar app and try again.");
  }
  const events: RawEvent[] = [];
  let cur: RawEvent | null = null;
  let nested = 0; // components inside a VEVENT (VALARM) whose properties must be ignored
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const up = line.toUpperCase();
    if (up === "BEGIN:VEVENT") {
      cur = { props: [] };
      nested = 0;
      continue;
    }
    if (!cur) continue;
    if (up === "END:VEVENT") {
      events.push(cur);
      cur = null;
      continue;
    }
    if (up.startsWith("BEGIN:")) nested++;
    else if (up.startsWith("END:")) nested = Math.max(0, nested - 1);
    else if (nested === 0) {
      const p = parseProp(line);
      if (p) cur.props.push(p);
    }
  }
  return events;
}

const first = (e: RawEvent, name: string) => e.props.find((p) => p.name === name);
const all = (e: RawEvent, name: string) => e.props.filter((p) => p.name === name);

// ---------------------------------------------------------------- times and zones

function parseCivil(value: string): { t: CivilTime; dateOnly: boolean; utc: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const t: CivilTime = { y: +m[1], m: +m[2], d: +m[3], hh: +(m[4] ?? 0), mm: +(m[5] ?? 0), ss: +(m[6] ?? 0) };
  return { t, dateOnly: m[4] === undefined, utc: m[7] === "Z" };
}

function zoneOf(p: Prop, utc: boolean): Zone {
  if (utc) return { kind: "utc" };
  const tzid = p.params.TZID;
  if (!tzid) return { kind: "local" };
  const name = WINDOWS_ZONES[tzid] ?? tzid.replace(/^\/[^/]*\/[^/]*\//, ""); // "/mozilla.org/20050126_1/Europe/Prague"
  return validZone(name) ? { kind: "tz", tz: name } : { kind: "local" };
}

const zoneCache = new Map<string, Intl.DateTimeFormat | null>();
function formatter(tz: string): Intl.DateTimeFormat | null {
  if (!zoneCache.has(tz)) {
    try {
      zoneCache.set(tz, new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
    } catch {
      zoneCache.set(tz, null);
    }
  }
  return zoneCache.get(tz)!;
}
const validZone = (tz: string) => formatter(tz) !== null;

/** Zone offset (ms, east positive) at an instant. */
function offsetAt(tz: string, ms: number): number {
  const parts = formatter(tz)!.formatToParts(new Date(ms));
  const v = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour") % 24, v("minute"), v("second"));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * Wall-clock time in a zone → instant. A time repeated when clocks go back maps to the
 * earlier instant (RFC 5545 3.3.5); a time the clocks skip moves forward past the gap.
 */
function toInstant(t: CivilTime, zone: Zone): number {
  const naive = Date.UTC(t.y, t.m - 1, t.d, t.hh, t.mm, t.ss);
  if (zone.kind === "utc") return naive;
  if (zone.kind === "local") return new Date(t.y, t.m - 1, t.d, t.hh, t.mm, t.ss).getTime();
  // Offsets a day either side cover any transition near this wall time.
  const before = offsetAt(zone.tz, naive - DAY);
  const after = offsetAt(zone.tz, naive + DAY);
  const fits = [naive - before, naive - after].filter((ms) => ms + offsetAt(zone.tz, ms) === naive);
  if (fits.length) return Math.min(...fits);
  return naive - before; // skipped: read with the offset in force before the gap, which lands after it
}

function parseDuration(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const ms = (+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * DAY + +(m[4] ?? 0) * 3_600_000 + +(m[5] ?? 0) * 60_000 + +(m[6] ?? 0) * 1000;
  return m[1] === "-" ? -ms : ms;
}

// ---------------------------------------------------------------- civil date arithmetic

const civilDay = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY; // day number
function fromDayNumber(n: number): { y: number; m: number; d: number } {
  const dt = new Date(n * DAY);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** 0 = Monday … 6 = Sunday */
const weekdayOf = (dayNum: number) => (new Date(dayNum * DAY).getUTCDay() + 6) % 7;
const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

// ---------------------------------------------------------------- repeat rules

interface Rule {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count?: number;
  until?: number; // instant
  byDay?: { n: number; wd: number }[]; // n = 0 means every such weekday
  byMonthDay?: number[];
  byMonth?: number[];
  setPos?: number[]; // which of the days found in a month: 2 = the second, -1 = the last
  wkst?: number; // week start, 0 = Monday (default) … 6 = Sunday
}

function parseRule(v: string, zone: Zone): Rule | "unsupported" {
  const parts: Record<string, string> = {};
  for (const kv of v.split(";")) {
    const [k, val] = kv.split("=");
    if (k && val !== undefined) parts[k.toUpperCase()] = val.toUpperCase();
  }
  const freq = parts.FREQ;
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return "unsupported";
  const known = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "BYSETPOS", "WKST"]);
  if (Object.keys(parts).some((k) => !known.has(k))) return "unsupported";
  const rule: Rule = { freq, interval: Math.max(1, parseInt(parts.INTERVAL ?? "1", 10) || 1) };
  if (parts.COUNT) rule.count = Math.max(0, parseInt(parts.COUNT, 10) || 0);
  if (parts.UNTIL) {
    const u = parseCivil(parts.UNTIL);
    if (!u) return "unsupported";
    // A date-only UNTIL includes that whole day.
    rule.until = u.dateOnly ? toInstant({ ...u.t, hh: 23, mm: 59, ss: 59 }, zone) : toInstant(u.t, u.utc ? { kind: "utc" } : zone);
  }
  if (parts.BYDAY) {
    const days: { n: number; wd: number }[] = [];
    for (const tok of parts.BYDAY.split(",")) {
      const m = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(tok);
      if (!m) return "unsupported";
      days.push({ n: m[1] ? parseInt(m[1], 10) : 0, wd: WEEKDAYS.indexOf(m[2]) });
    }
    const isInMonths = freq === "MONTHLY" || (freq === "YEARLY" && !!parts.BYMONTH);
    if (!isInMonths && (freq === "YEARLY" || days.some((x) => x.n !== 0))) return "unsupported";
    rule.byDay = days;
  }
  if (parts.BYMONTH) {
    rule.byMonth = parts.BYMONTH.split(",").map(Number).sort((a, b) => a - b);
    if (rule.byMonth.some((x) => !Number.isInteger(x) || x < 1 || x > 12)) return "unsupported";
  }
  if (parts.WKST) {
    const w = WEEKDAYS.indexOf(parts.WKST);
    if (w < 0) return "unsupported";
    rule.wkst = w;
  }
  if (parts.BYMONTHDAY) {
    if (freq !== "MONTHLY" && freq !== "YEARLY") return "unsupported";
    const ds = parts.BYMONTHDAY.split(",").map((x) => parseInt(x, 10));
    if (ds.some((x) => !x || Math.abs(x) > 31)) return "unsupported";
    rule.byMonthDay = ds;
  }
  if (rule.byDay && rule.byMonthDay) return "unsupported";
  // "The first Friday" is often written as "Fridays, number 1 of them" (WCW-252). In a year it counts over all its months.
  if (parts.BYSETPOS) {
    const pos = parts.BYSETPOS.split(",").map(Number);
    if (pos.some((x) => !Number.isInteger(x) || !x) || !(rule.byDay || rule.byMonthDay) || !(freq === "MONTHLY" || (freq === "YEARLY" && rule.byMonth?.length === 1))) return "unsupported";
    rule.setPos = pos;
  }
  return rule;
}

/**
 * The days a repeat that can't be read may fall on, between two day numbers (WCW-252): its weekdays when it names some,
 * else every day, up to the end it gives. Nobody is free then as far as the file says.
 */
function maybeDays(v: string, zone: Zone, from: number, to: number): number[] {
  const wds = [...(/BYDAY=([^;]*)/i.exec(v)?.[1] ?? "").toUpperCase().matchAll(/(MO|TU|WE|TH|FR|SA|SU)/g)].map((x) => WEEKDAYS.indexOf(x[1]));
  const u = parseCivil(/UNTIL=([^;]*)/i.exec(v)?.[1] ?? "");
  const last = u ? Math.min(to, Math.floor(toInstant(u.t, u.utc ? { kind: "utc" } : zone) / DAY) + 1) : to;
  return Array.from({ length: Math.max(0, last - from + 1) }, (_, i) => from + i).filter((d) => !wds.length || wds.includes(weekdayOf(d)));
}

/** Days (as day numbers) of one month that match a MONTHLY rule. */
function monthDays(y: number, m: number, rule: Rule, startDay: number): number[] {
  const dim = daysInMonth(y, m);
  const out: number[] = [];
  if (rule.byDay) {
    for (const { n, wd } of rule.byDay) {
      const matches: number[] = [];
      for (let d = 1; d <= dim; d++) if (weekdayOf(civilDay(y, m, d)) === wd) matches.push(d);
      if (n === 0) out.push(...matches);
      else {
        const pick = n > 0 ? matches[n - 1] : matches[matches.length + n];
        if (pick) out.push(pick);
      }
    }
  } else {
    for (const d of rule.byMonthDay ?? [startDay]) {
      const day = d > 0 ? d : dim + d + 1;
      if (day >= 1 && day <= dim) out.push(day); // 31st in a 30-day month: skipped, as RFC 5545 says
    }
  }
  const days = [...new Set(out)].sort((a, b) => a - b);
  const at = rule.setPos?.map((n) => days[n > 0 ? n - 1 : days.length + n]);
  return (at ? days.filter((d) => at.includes(d)) : days).map((d) => civilDay(y, m, d));
}

/**
 * Calls `emit` with the start day number of each occurrence, in order, starting at
 * DTSTART's day, until `emit` returns false or the steps run out.
 */
function eachDay(rule: Rule, start: CivilTime, emit: (dayNum: number) => boolean, skipToDay = -Infinity) {
  const d0 = civilDay(start.y, start.m, start.d);
  let steps = 0;
  // Without COUNT, whole periods before the range can be jumped over (an old daily
  // series would otherwise use up the step limit before reaching today).
  const jump = rule.count === undefined && skipToDay > d0 + 400 ? skipToDay - 400 - d0 : 0;
  const go = (day: number) => (day < d0 || (rule.byMonth && !rule.byMonth.includes(fromDayNumber(day).m)) ? true : emit(day));
  if (rule.freq === "DAILY") {
    for (let day = d0 + Math.floor(jump / rule.interval) * rule.interval; steps < MAX_STEPS; day += rule.interval, steps++) {
      if (rule.byDay && !rule.byDay.some((x) => x.wd === weekdayOf(day))) continue;
      if (!go(day)) return;
    }
  } else if (rule.freq === "WEEKLY") {
    // Weeks begin on WKST (default Monday); with INTERVAL > 1 that decides which weeks count.
    const ws = rule.wkst ?? 0;
    const sinceStart = (wd: number) => (wd - ws + 7) % 7;
    const weekStart = d0 - sinceStart(weekdayOf(d0));
    const offs = [...new Set((rule.byDay ? rule.byDay.map((x) => x.wd) : [weekdayOf(d0)]).map(sinceStart))].sort((a, b) => a - b);
    const period = 7 * rule.interval;
    for (let wk = weekStart + Math.floor(jump / period) * period; steps < MAX_STEPS; wk += period, steps++) {
      for (const off of offs) if (!go(wk + off)) return;
    }
  } else if (rule.freq === "MONTHLY") {
    const months = Math.floor(jump / 31 / rule.interval) * rule.interval;
    for (let i = months; steps < MAX_STEPS; i += rule.interval, steps++) {
      const mi = start.m - 1 + i;
      const y = start.y + Math.floor(mi / 12);
      const m = (mi % 12) + 1;
      for (const day of monthDays(y, m, rule, start.d)) if (!go(day)) return;
    }
  } else {
    for (let y = start.y; steps < MAX_STEPS; y += rule.interval, steps++) {
      // 29 Feb in a non-leap year is no day of that month
      for (const m of rule.byMonth ?? (rule.byMonthDay ? Array.from({ length: 12 }, (_, i) => i + 1) : [start.m])) for (const day of monthDays(y, m, rule, start.d)) if (!go(day)) return;
    }
  }
}

// ---------------------------------------------------------------- import

/** What one event says about the person: busy, maybe (tentative) or free (transparent). */
export type IcsShow = "busy" | "tentative" | "free";

/** One time an event happens, clipped to the range. Never carries what the event is. */
export interface IcsInstance {
  start: number;
  end: number;
  show: IcsShow;
  allDay: boolean;
  /** UID + the instance's original start, for dedupe; hashed before it leaves this module. */
  key: string;
}

/** Why an event couldn't be read, in buckets the person can be told about. */
export type IcsUnreadable = "no_start" | "bad_time" | "no_end";

export interface IcsReadResult {
  instances: IcsInstance[];
  /** Series (or single events) with at least one time in the range, per kind. */
  series: { busy: number; tentative: number; free: number; allDay: number };
  cancelled: number;
  unreadable: Record<IcsUnreadable, number>;
  /** Times in the range that something may be on: its end, or the days it comes back, couldn't be read. Nobody is free then as far as we know (WCW-252). */
  unread: BusyInterval[];
  /** Repeating events whose rule wasn't understood (only their first time was used). */
  unsupportedRepeats: number;
  /** Series that hit the expansion limit (MAX_STEPS) before the range ended. */
  capped: number;
  /** X-WR-CALNAME values, shown in the preview only, never kept. */
  calendarNames: string[];
}

/** Most VEVENTs one file may hold (a hostile file can't hang the page). */
export const MAX_ICS_EVENTS = 20_000;

/** "local" = the device's own clock; else an IANA zone used for floating times and all-day dates. */
export interface IcsReadOptions {
  floating?: string;
}

/** Wall-clock time in a zone → instant (exported for the CSV rota reader). */
export function wallToInstant(t: { y: number; m: number; d: number; hh: number; mm: number }, zone?: string): number {
  return toInstant({ ...t, ss: 0 }, zone && validZone(zone) ? { kind: "tz", tz: zone } : { kind: "local" });
}

/**
 * Reads every time an event happens between rangeStart and rangeEnd, with whether it
 * makes the person busy. Titles, places, people, notes, URLs and attachments are never
 * read into the result. Throws IcsImportError when the text isn't a calendar.
 */
export function readIcs(text: string, rangeStart: number, rangeEnd: number, opts: IcsReadOptions = {}): IcsReadResult {
  const events = readEvents(text);
  if (events.length > MAX_ICS_EVENTS) throw new IcsImportError("too_many");
  const floating: Zone = opts.floating && validZone(opts.floating) ? { kind: "tz", tz: opts.floating } : { kind: "local" };
  const zoneFor = (p: Prop, utc: boolean): Zone => {
    const z = zoneOf(p, utc);
    return z.kind === "local" ? floating : z;
  };
  const result: IcsReadResult = {
    instances: [],
    series: { busy: 0, tentative: 0, free: 0, allDay: 0 },
    cancelled: 0,
    unreadable: { no_start: 0, bad_time: 0, no_end: 0 },
    unread: [],
    unsupportedRepeats: 0,
    capped: 0,
    calendarNames: [],
  };
  for (const l of unfold(text)) {
    const p = /^X-WR-CALNAME/i.test(l) ? parseProp(l.trim()) : null;
    if (p?.value && !result.calendarNames.includes(p.value)) result.calendarNames.push(p.value.slice(0, 80));
  }

  // Moved or cancelled single times of a series: UID → instants of the original times.
  const overridden = new Map<string, Set<number>>();
  for (const e of events) {
    const rid = first(e, "RECURRENCE-ID");
    const uid = first(e, "UID")?.value;
    if (!rid || !uid) continue;
    const c = parseCivil(rid.value);
    if (!c) continue;
    const set = overridden.get(uid) ?? new Set<number>();
    set.add(c.dateOnly ? civilDay(c.t.y, c.t.m, c.t.d) : toInstant(c.t, zoneFor(rid, c.utc)));
    overridden.set(uid, set);
  }

  let anon = 0;
  for (const e of events) {
    if (first(e, "STATUS")?.value.toUpperCase() === "CANCELLED") {
      result.cancelled++;
      continue;
    }
    const ds = first(e, "DTSTART");
    if (!ds) {
      result.unreadable.no_start++;
      continue;
    }
    const start = parseCivil(ds.value);
    if (!start) {
      result.unreadable.bad_time++;
      continue;
    }
    const allDay = start.dateOnly || ds.params.VALUE?.toUpperCase() === "DATE";
    // Outlook also writes its own busy status (FREE, TENTATIVE, BUSY, OOF, WORKINGELSEWHERE).
    const ms = first(e, "X-MICROSOFT-CDO-BUSYSTATUS")?.value.toUpperCase();
    const show: IcsShow =
      first(e, "TRANSP")?.value.toUpperCase() === "TRANSPARENT" || ms === "FREE" ? "free"
      : first(e, "STATUS")?.value.toUpperCase() === "TENTATIVE" || ms === "TENTATIVE" ? "tentative"
      : "busy";
    const zone = allDay ? floating : zoneFor(ds, start.utc);
    const startMs = toInstant(allDay ? { ...start.t, hh: 0, mm: 0, ss: 0 } : start.t, zone);

    // Length: exact for timed events; whole days for all-day ones (wall clock, so a clock change keeps midnight).
    let duration: number | null = null;
    let days = 1;
    let unread: IcsUnreadable | null = null;
    const de = first(e, "DTEND");
    const dEnd = de && parseCivil(de.value);
    if (de && !dEnd) unread = "bad_time";
    else if (allDay) {
      if (dEnd) days = civilDay(dEnd.t.y, dEnd.t.m, dEnd.t.d) - civilDay(start.t.y, start.t.m, start.t.d);
      else {
        const du = first(e, "DURATION");
        const ms = du ? parseDuration(du.value) : DAY;
        days = ms === null ? 0 : Math.round(ms / DAY);
      }
      if (days <= 0) days = 1; // DTEND equal to DTSTART on a date: one day (RFC 5545 3.6.1)
    } else {
      const du = first(e, "DURATION");
      duration = de && dEnd ? toInstant(dEnd.t, zoneFor(de, dEnd.utc)) - startMs : du ? parseDuration(du.value) : null;
      if (!duration || duration <= 0) unread = de || du ? "bad_time" : "no_end";
    }
    if (unread) {
      result.unreadable[unread]++;
      duration = 1; // when it starts is known: enough to leave the days it is on alone
    }

    const uid = first(e, "UID")?.value ?? `anon-${anon++}`;
    const isOverride = !!first(e, "RECURRENCE-ID");
    const rr = isOverride ? undefined : first(e, "RRULE");
    let put = false;
    const startOn = (dayNum: number) => {
      const { y, m, d } = fromDayNumber(dayNum);
      return toInstant(allDay ? { y, m, d, hh: 0, mm: 0, ss: 0 } : { ...start.t, y, m, d }, zone);
    };
    const endOf = (s: number, dayNum: number) => (allDay ? startOn(dayNum + days) : s + duration!);
    const add = (s: number, dayNum: number, original: number) => {
      const end = endOf(s, dayNum);
      if (end > rangeStart && s < rangeEnd && unread) result.unread.push({ start: Math.max(s, rangeStart), end: Math.min(end, rangeEnd) });
      else if (end > rangeStart && s < rangeEnd) {
        result.instances.push({ start: Math.max(s, rangeStart), end: Math.min(end, rangeEnd), show, allDay, key: `${uid}|${original}` });
        put = true;
      }
    };

    const rule = rr ? parseRule(rr.value, zone) : undefined;
    const d0 = civilDay(start.t.y, start.t.m, start.t.d);
    if (!rule || rule === "unsupported") {
      if (rule === "unsupported") {
        result.unsupportedRepeats++;
        for (const day of maybeDays(rr!.value, zone, Math.max(d0 + 1, Math.floor(rangeStart / DAY) - 1), Math.floor(rangeEnd / DAY) + 1)) {
          const s = startOn(day), end = endOf(s, day);
          if (end > rangeStart && s < rangeEnd) result.unread.push({ start: Math.max(s, rangeStart), end: Math.min(end, rangeEnd) });
        }
      }
      // A moved instance keeps the key of the time it replaced, so a re-import matches it.
      const rid = isOverride ? first(e, "RECURRENCE-ID")! : null;
      const rc = rid ? parseCivil(rid.value) : null;
      const original = rc ? (rc.dateOnly ? civilDay(rc.t.y, rc.t.m, rc.t.d) : toInstant(rc.t, zoneFor(rid!, rc.utc))) : startMs;
      add(startMs, d0, original);
    } else {
      const skip = new Set<number>();
      for (const ex of all(e, "EXDATE")) {
        for (const v of ex.value.split(",")) {
          const c = parseCivil(v);
          if (c) skip.add(c.dateOnly ? civilDay(c.t.y, c.t.m, c.t.d) : toInstant(c.t, zoneFor(ex, c.utc)));
        }
      }
      const moved = overridden.get(uid) || new Set<number>();
      let n = 0, last = startMs;
      let ended = false;
      eachDay(rule, start.t, (dayNum) => {
        const s = startOn(dayNum);
        if (rule.until !== undefined && s > rule.until) return (ended = true), false;
        if (rule.count !== undefined && n >= rule.count) return (ended = true), false;
        n++;
        last = s;
        if (s >= rangeEnd) return (ended = true), false;
        if (skip.has(s) || skip.has(dayNum) || moved.has(s) || moved.has(dayNum)) return true;
        add(s, dayNum, s);
        return true;
      }, Math.floor(rangeStart / DAY));
      if (!ended) {
        result.capped++;
        if (last < rangeEnd) result.unread.push({ start: Math.max(last, rangeStart), end: rangeEnd });
      }
    }
    if (put) {
      if (allDay) result.series.allDay++;
      else result.series[show]++;
    }
  }
  return result;
}

/**
 * Busy times between rangeStart and rangeEnd from an .ics text (WCW-041): timed events
 * that aren't marked free, merged. Throws IcsImportError when the text isn't a calendar.
 */
export function parseIcsBusy(text: string, rangeStart: number, rangeEnd: number): IcsImportResult {
  const r = readIcs(text, rangeStart, rangeEnd);
  const timed = r.instances.filter((i) => !i.allDay && i.show !== "free");
  return {
    busy: mergeIntervals(timed),
    events: r.series.busy + r.series.tentative,
    skippedAllDay: r.series.allDay,
    skippedFree: r.series.free,
    unsupportedRepeats: r.unsupportedRepeats,
  };
}

/** Sorts and joins overlapping or touching intervals. */
export function mergeIntervals(list: BusyInterval[]): BusyInterval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: BusyInterval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ start: iv.start, end: iv.end });
  }
  return out;
}
