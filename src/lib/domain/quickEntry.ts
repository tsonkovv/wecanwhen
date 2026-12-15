/**
 * Quick entry (WCW-069): reads a plan typed as one line, like "Dinner Fri 7pm" or
 * "coffee tomorrow 10:30-11:30", and pulls out the day and the time. The words it
 * understood come back as spans, so the form can show them as chips and remove them
 * from the line again. What is left is the plan's name.
 *
 * Pure: no framework, no clock of its own (pass `today`), English words only.
 */

export type QuickSpan = { kind: "day" | "time" | "allDay"; start: number; end: number };
export type QuickPlan = {
  /** The line with the day and time words taken out. */
  title: string;
  date?: string;
  from?: string;
  to?: string;
  allDay?: boolean;
  /** Times not typed but read from the name ("dinner" → 19:00). */
  timeGuessed?: boolean;
  spans: QuickSpan[];
};

const WEEKDAYS: [RegExp, number][] = [
  [/^sun(day)?$/, 0],
  [/^mon(day)?$/, 1],
  [/^tue(s|sday)?$/, 2],
  [/^wed(s|nesday)?$/, 3],
  [/^thu(r|rs|rsday)?$/, 4],
  [/^fri(day)?$/, 5],
  [/^sat(urday)?$/, 6],
];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Usual slot for a plan by its name, when no time is typed. First match wins. */
const SLOTS: [RegExp, string, string][] = [
  [/\bbreakfast\b/, "09:00", "10:00"],
  [/\bbrunch\b/, "11:00", "13:00"],
  [/\blunch\b/, "12:30", "13:30"],
  [/\b(coffee|tea)\b/, "15:00", "16:00"],
  [/\bdinner\b|\bsupper\b/, "19:00", "21:00"],
  [/\b(drinks|beers?|pub|bar)\b/, "20:00", "22:00"],
  [/\b(movie|movies|cinema|film)\b/, "20:00", "22:00"],
];
const TONIGHT: [string, string] = ["19:00", "21:00"];

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const isoParts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
export function plusDays(iso: string, n: number): string {
  const [y, m, d] = isoParts(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return isoOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const weekdayOf = (iso: string) => {
  const [y, m, d] = isoParts(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
/** The next date on that weekday; today counts. */
export const nextWeekday = (today: string, wd: number) => plusDays(today, (wd - weekdayOf(today) + 7) % 7);

/** A real calendar date, this year or next if it has passed. */
function dayMonth(today: string, d: number, m: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const [y] = isoParts(today);
  for (const year of [y, y + 1]) {
    const iso = isoOf(year, m, d);
    if (plusDays(iso, 0) !== iso) return undefined; // 31 Feb
    if (iso >= today) return iso;
  }
  return undefined;
}

/** "7", "7:30", "19.15" + optional am/pm → minutes after midnight. */
function clock(h: number, min: number, ap?: string): number | undefined {
  if (min > 59) return undefined;
  if (ap === "am" || ap === "pm") {
    if (h < 1 || h > 12) return undefined;
    return ((h % 12) + (ap === "pm" ? 12 : 0)) * 60 + min;
  }
  if (h > 23) return undefined;
  return h * 60 + min;
}

const TIME = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|h)?`;
const RANGE = new RegExp(String.raw`\b(?:from\s+)?${TIME}\s*(?:-|–|—|to|till|until)\s*${TIME}(?![\w])`, "gi");
const SINGLE = new RegExp(String.raw`(?:\b(at|@)\s*|\b)(\d{1,2})(?:([:.])(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|h)?(?![\w:.]|\.\d)`, "gi");
const normAp = (s?: string) => (s ? s.toLowerCase().replace(/\./g, "") : undefined);

/** Bare "at 7": an evening plan, unless it is clearly a morning; "at 9" is evening only for evening plans. */
const bareHour = (h: number, morning: boolean, evening: boolean) =>
  morning ? h : (h >= 1 && h <= 7) || (evening && h >= 8 && h <= 11) ? h + 12 : h;

export function parseQuickPlan(line: string, today: string, now = "00:00"): QuickPlan {
  const spans: QuickSpan[] = [];
  const lower = line.toLowerCase();
  const taken = (a: number, b: number) => spans.some((s) => a < s.end && b > s.start);
  const take = (kind: QuickSpan["kind"], a: number, b: number) => spans.push({ kind, start: a, end: b });
  const morning = /\b(breakfast|morning|brunch)\b/.test(lower);
  const evening = /\b(dinner|supper|drinks|beers?|pub|bar|movies?|cinema|film|party|tonight|evening|night)\b/.test(lower);
  let date: string | undefined;
  let fromMin: number | undefined;
  let toMin: number | undefined;
  let allDay = false;
  let tonight = false;

  const allDayM = /\ball[- ]day\b/i.exec(line);
  if (allDayM) {
    allDay = true;
    take("allDay", allDayM.index, allDayM.index + allDayM[0].length);
  }

  // Times: ranges first, so "7-9pm" is one span.
  for (const m of line.matchAll(RANGE)) {
    const [, h1, m1, a1, h2, m2, a2] = m;
    const ap2 = normAp(a2);
    let ap1 = normAp(a1);
    if (!ap1 && (ap2 === "am" || ap2 === "pm")) {
      // "7-9pm": both pm, unless the start would then come after the end ("11-1pm").
      ap1 = Number(h1) % 12 <= Number(h2) % 12 ? ap2 : ap2 === "pm" ? "am" : "pm";
    }
    if (!ap1 && !ap2 && !m1 && !m2 && !/^from\b/i.test(m[0])) continue; // "2-3" alone is too vague
    let a = clock(Number(h1), Number(m1 ?? 0), ap1 === "h" ? undefined : ap1);
    let b = clock(Number(h2), Number(m2 ?? 0), ap2 === "h" ? undefined : ap2);
    if (a === undefined || b === undefined) continue;
    if (!ap1 && !ap2 && !m1 && !m2) {
      a = bareHour(Number(h1), morning, evening) * 60;
      b = bareHour(Number(h2), morning, evening) * 60;
    }
    fromMin = a;
    toMin = b;
    take("time", m.index!, m.index! + m[0].length);
    break;
  }
  if (fromMin === undefined) {
    for (const m of line.matchAll(SINGLE)) {
      const [whole, at, h, sep, mm, apRaw] = m;
      const ap = normAp(apRaw);
      // "12.10" with no am/pm and no "at" is a date (12 Oct), not a time.
      if (sep === "." && !ap && !at && Number(mm) <= 12) continue;
      const start = m.index! + (whole.length - whole.trimStart().length);
      const end = m.index! + whole.length;
      if (taken(start, end)) continue;
      let v: number | undefined;
      if (ap === "am" || ap === "pm") v = clock(Number(h), Number(mm ?? 0), ap);
      else if (ap === "h" || mm) v = clock(Number(h), Number(mm ?? 0));
      else if (at) v = Number(h) <= 12 ? bareHour(Number(h), morning, evening) * 60 : clock(Number(h), 0);
      if (v === undefined) continue;
      fromMin = v;
      take("time", start, end);
      break;
    }
  }
  const noon = /\b(at\s+)?(noon|midday|midnight)\b/i.exec(line);
  if (fromMin === undefined && noon) {
    fromMin = /midnight/i.test(noon[2]) ? 0 : 12 * 60;
    take("time", noon.index, noon.index + noon[0].length);
  }

  // Days.
  const words = [...line.matchAll(/[\p{L}\d][\p{L}\d'’]*/gu)];
  for (let i = 0; i < words.length && !date; i++) {
    const w = words[i];
    const word = w[0].toLowerCase();
    const s = w.index!;
    const e = s + w[0].length;
    if (taken(s, e)) continue;
    const prev = words[i - 1];
    const prevWord = prev?.[0].toLowerCase();
    const lead = prev && ["on", "this", "next"].includes(prevWord!) && !taken(prev.index!, s) ? prev.index! : s;
    if (word === "today") { date = today; take("day", lead, e); }
    else if (word === "tonight") { date = today; tonight = true; take("day", lead, e); }
    else if (["tomorrow", "tmrw", "tmr", "tomorow"].includes(word)) { date = plusDays(today, 1); take("day", lead, e); }
    else if (word === "weekend") { date = weekdayOf(today) === 0 ? today : nextWeekday(today, 6); take("day", lead, e); }
    else {
      const wd = WEEKDAYS.find(([re]) => re.test(word))?.[1];
      // "sun", "sat", "wed" are words too: only a day when it reads like one.
      const plainWord = ["sun", "sat", "wed"].includes(word) && w[0] === word && lead === s && i < words.length - 1 && !/^\d/.test(words[i + 1][0]) && !taken(words[i + 1].index!, words[i + 1].index! + 1);
      if (wd !== undefined && !plainWord) {
        // "Sat" never means a past day; "next Sat" skips today.
        let d = nextWeekday(today, wd);
        if (prevWord === "next" && d === today) d = plusDays(d, 7);
        date = d;
        take("day", lead, e);
        continue;
      }
      // "24 dec", "dec 24", "24th dec"
      const mon = MONTHS.findIndex((x) => word.startsWith(x) && word.length <= 9);
      if (mon >= 0) {
        const next = words[i + 1];
        const before = prev && /^\d{1,2}(st|nd|rd|th)?$/i.test(prev[0]) && !taken(prev.index!, s) ? prev : undefined;
        const after = !before && next && /^\d{1,2}(st|nd|rd|th)?$/i.test(next[0]) && !taken(next.index!, next.index! + next[0].length) ? next : undefined;
        const num = before ?? after;
        if (num) {
          const iso = dayMonth(today, parseInt(num[0], 10), mon + 1);
          if (iso) {
            date = iso;
            take("day", Math.min(num.index!, s), Math.max(num.index! + num[0].length, e));
          }
        }
      }
    }
  }
  if (!date) {
    // "24/12", "24.12.", "24/12/2027": day first (EU), unless that can't be a date.
    const m = /\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\.?(?![\d:])/.exec(line);
    if (m && !taken(m.index, m.index + m[0].length)) {
      let [d, mo] = [Number(m[1]), Number(m[2])];
      if (mo > 12 && d <= 12) [d, mo] = [mo, d];
      let iso = dayMonth(today, d, mo);
      if (iso && m[3]) {
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        iso = isoOf(y, mo, d);
      }
      if (iso) {
        date = iso;
        take("day", m.index, m.index + m[0].length);
      }
    }
  }

  // A time with no day: today if it is still ahead, otherwise tomorrow.
  if (!date && fromMin !== undefined && !allDay) date = hhmm(fromMin) > now ? today : plusDays(today, 1);

  let timeGuessed = false;
  if (fromMin === undefined && !allDay) {
    const slot = SLOTS.find(([re]) => re.test(lower));
    const pick = slot ? [slot[1], slot[2]] : tonight ? TONIGHT : undefined;
    if (pick) {
      const [a, b] = pick.map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
      fromMin = a;
      toMin = b;
      timeGuessed = true;
    }
  }
  if (fromMin !== undefined && toMin === undefined) toMin = fromMin + 120;

  spans.sort((a, b) => a.start - b.start);
  const title = tidy(removeSpans(line, spans));
  return {
    title,
    ...(date ? { date } : {}),
    ...(allDay ? { allDay: true } : fromMin !== undefined ? { from: hhmm(fromMin), to: hhmm(toMin!) } : {}),
    ...(timeGuessed ? { timeGuessed } : {}),
    spans,
  };
}

/** The line without these spans, spaces collapsed. */
export function removeSpans(line: string, spans: { start: number; end: number }[]): string {
  let out = "";
  let at = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    out += line.slice(at, s.start);
    at = Math.max(at, s.end);
  }
  return (out + line.slice(at)).replace(/\s{2,}/g, " ").replace(/\s+([,.!?])/g, "$1");
}

/** Drops words left dangling at the end ("Dinner at", "Lunch on,"). */
function tidy(s: string): string {
  let t = s.trim();
  for (;;) {
    const next = t.replace(/[\s,;–-]+$/, "").replace(/\s+(at|on|from|this|next|@)$/i, "").replace(/^(at|on|from|@)\s+/i, "");
    if (next === t) return t;
    t = next;
  }
}

/**
 * The slot this household plans most, from recent plans' wall-clock times
 * (newest first). Needs the same slot twice to count as a habit; otherwise 18:00–20:00.
 */
export function usualSlot(recent: { from: string; to: string }[]): { from: string; to: string } {
  const counts = new Map<string, number>();
  for (const r of recent.slice(0, 30)) counts.set(`${r.from}-${r.to}`, (counts.get(`${r.from}-${r.to}`) ?? 0) + 1);
  let best: string | undefined;
  for (const [k, n] of counts) if (n >= 2 && (!best || n > counts.get(best)!)) best = k;
  if (!best) return { from: "18:00", to: "20:00" };
  const [from, to] = best.split("-");
  return { from, to };
}

/** Later today if that slot has passed: the next full hour, for two hours. */
export function stillAhead(slot: { from: string; to: string }, isToday: boolean, now: string): { from: string; to: string } {
  if (!isToday || slot.from > now) return slot;
  const h = Math.min(Number(now.slice(0, 2)) + 1, 23);
  return { from: hhmm(h * 60), to: hhmm(Math.min(h * 60 + 120, 23 * 60 + 59)) };
}
