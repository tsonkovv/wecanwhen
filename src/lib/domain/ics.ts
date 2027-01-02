/**
 * iCalendar (.ics, RFC 5545) export of a plan, so it can be added to Apple,
 * Google or Outlook calendars (WCW-030). Built entirely on the device: nothing
 * is uploaded. No framework imports.
 *
 * Timed plans are written in UTC, so they land at the same instant in any
 * calendar app whatever its time zone. All-day plans are written as local
 * dates (VALUE=DATE), end exclusive, as the standard requires.
 */

export interface IcsPlan {
  id: string;
  title: string;
  /** Start and end as epoch ms. */
  start: number;
  end: number;
  allDay: boolean;
  note?: string;
  /** Where (WCW-058 to-dos). */
  location?: string;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** 20271028T183000Z */
export function icsUtc(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** Local calendar date of an instant: 20271028 */
export function icsLocalDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

/** The day after a YYYYMMDD date. */
function nextDate(yyyymmdd: string): string {
  const d = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8) + 1));
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** Escapes TEXT values: backslash, semicolon, comma and line breaks. */
export function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** Folds a content line at 75 octets (UTF-8), never splitting a character. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + n > limit) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/** A complete VCALENDAR with one VEVENT. `now` is the DTSTAMP (for tests). */
export function planToIcs(plan: IcsPlan, now: number = Date.now()): string {
  let when: string[];
  if (plan.allDay) {
    const start = icsLocalDate(plan.start);
    // End is exclusive; a stored all-day plan ends at the next local midnight.
    let end = icsLocalDate(plan.end - 1);
    end = end < start ? nextDate(start) : nextDate(end);
    when = [`DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`];
  } else {
    when = [`DTSTART:${icsUtc(plan.start)}`, `DTEND:${icsUtc(Math.max(plan.end, plan.start))}`];
  }
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//WeCanWhen//Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    // Stable per plan: downloading it again updates the same calendar entry.
    `UID:${plan.id}@wecanwhen.app`,
    `DTSTAMP:${icsUtc(now)}`,
    ...when,
    `SUMMARY:${icsEscape(plan.title.trim() || "Plan")}`,
    ...(plan.note?.trim() ? [`DESCRIPTION:${icsEscape(plan.note.trim())}`] : []),
    ...(plan.location?.trim() ? [`LOCATION:${icsEscape(plan.location.trim())}`] : []),
    // Free reminder baseline (WCW-047, WCW-D60): the phone's own calendar
    // reminds, so it works with no account, no server and no push permission.
    // Timed plans: 1 hour before. All-day plans: 09:00 the day before
    // (15 h before the local midnight start). Apple and Outlook honour this;
    // Google Calendar applies its own default notifications instead.
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(plan.title.trim() || "Plan")}`,
    `TRIGGER:${plan.allDay ? "-PT15H" : "-PT1H"}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

export interface IcsReminder {
  id: string;
  title: string;
  /** Its date, "YYYY-MM-DD". */
  due: string;
  /** Speaks up this many days before. */
  days: number;
  /** Comes round every how many months, on the same date; 0 = once (or it counts from the day it's done). */
  months: number;
  /** The date it counts from, when that is another one: 31 August for a 28 February. */
  start?: string;
}
/**
 * A long-term reminder (WCW-224) as an all-day entry that comes round on its own, with the
 * phone's own reminder at 9:00 its days before. One that counts from the day it's done
 * goes in once: only the app knows when that will be.
 */
export function reminderToIcs(r: IcsReminder, now: number = Date.now()): string {
  const day = r.due.replaceAll("-", "");
  const name = icsEscape(r.title.trim() || "Reminder");
  // On the last day of its month because the month is shorter: it stands for the later day it counts from.
  const from = r.start ? +r.start.slice(8) : 0, isLast = nextDate(day).endsWith("01");
  const d = isLast ? Math.max(+day.slice(6), from) : +day.slice(6), yearly = r.months % 12 === 0;
  // A day some of its months don't have (the 31st, 29 February): their last day instead, like the app does.
  const last = d > 28 && (!yearly || day.slice(4, 6) === "02") ? `;BYMONTHDAY=${Array.from({ length: d - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1` : "";
  const rule = r.months > 0 ? [yearly && !last ? `RRULE:FREQ=YEARLY;INTERVAL=${r.months / 12}` : `RRULE:FREQ=MONTHLY;INTERVAL=${r.months}${last}`] : [];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//WeCanWhen//Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${r.id}@wecanwhen.app`,
    `DTSTAMP:${icsUtc(now)}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${nextDate(day)}`,
    ...rule,
    `SUMMARY:${name}`,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${name}`,
    // 9:00 that many days before; on the day itself it is 9 hours after its midnight.
    `TRIGGER:${r.days > 0 ? `-P${r.days - 1}DT15H` : "PT9H"}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(icsFold).join("\r\n") + "\r\n";
}

/** A safe file name from the plan title: "Dinner at Mia's" → "dinner-at-mia-s.ics". */
export function icsFileName(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${slug || "plan"}.ics`;
}
