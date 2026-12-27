/**
 * Calendar import v1 (WCW-198): an .ics export or a .csv rota → a preview of busy
 * blocks → (after the person confirms) busy entries. File upload only, read on the
 * device. What is kept: start, end, "busy", the source type and a one-way hash for
 * dedupe. Titles, descriptions, places, people, organisers, URLs, attachments and
 * calendar names never enter a block. No framework imports.
 */
import { addDays, isoFromMs } from "../dates";
import { mergeIntervals, readIcs, type BusyInterval, type IcsInstance, type IcsReadResult, type IcsUnreadable } from "./icsImport";
import { readRotaCsv, shiftInterval, type RotaMapping, type RotaRead, type RotaUnreadable } from "./rotaCsv";

export type ImportSource = "ics" | "csv";
export const IMPORT_WEEKS = [4, 8, 12] as const;
export type ImportWeeks = (typeof IMPORT_WEEKS)[number];
export const DEFAULT_WEEKS: ImportWeeks = 8;
/** Largest file read (bytes). */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
/** Most busy blocks one import keeps. */
export const MAX_BLOCKS = 3_000;

/** What else to count as busy, besides plain busy events (defaults: busy only). */
export interface ImportToggles {
  allDay: boolean;
  tentative: boolean;
  free: boolean;
}
export const BUSY_ONLY: ImportToggles = { allDay: false, tentative: false, free: false };

export type UnreadableReason = IcsUnreadable | RotaUnreadable;

/** One busy block ready to keep: times and a hash, nothing else. */
export interface ImportBlock extends BusyInterval {
  hash: string;
}

export interface ImportPreview {
  source: ImportSource;
  weeks: ImportWeeks;
  windowStart: number;
  windowEnd: number;
  /** Blocks as they'll be kept: deduped, exact overlaps merged, sorted. */
  blocks: ImportBlock[];
  /** First block start and last block end (null when there is none). */
  from: number | null;
  to: number | null;
  /** Busy blocks and hours per week of the window, from its first day. */
  perWeek: { start: number; blocks: number; hours: number }[];
  /** Same event time twice in the file, or exact same start and end. */
  duplicates: number;
  /** Already kept by the previous import of this source (replaced, not doubled). */
  alreadyImported: number;
  unreadable: Partial<Record<UnreadableReason, number>>;
  unreadableTotal: number;
  /** Left out by the toggles (or always: cancelled), per kind; series, not times. */
  left: { allDay: number; tentative: number; free: number; cancelled: number; offDays: number };
  /** Repeating events cut at the safety limit, or with a rule we can't read (first time only). */
  capped: number;
  unsupported: number;
  /** More blocks than MAX_BLOCKS: only the first ones are kept. */
  truncated: boolean;
  /** Shown in the preview only; never stored. */
  calendarNames: string[];
  /**
   * The days of the window whose other hours may be called free (WCW-252). A calendar holds everything somebody has,
   * so a day without an entry is free; a rota says nothing after its last row. Days with something that couldn't be
   * read or was left out stay as they were.
   */
  freeDays: string[];
  /** How many days those are that something was left out of. */
  openDays: number;
  /** The last day a rota speaks of (null for a calendar). */
  lastDay: string | null;
}

const DAY = 86_400_000;
const WEEK = 7 * DAY;

/** The local days between two moments (the end isn't in it). */
function daysOf(start: number, end: number): string[] {
  const out: string[] = [];
  for (let d = isoFromMs(start); d <= isoFromMs(end - 1); d = addDays(d, 1)) out.push(d);
  return out;
}

/** FNV-1a, two seeds → 16 hex. One-way: the dedupe key can't be read back into a time or an event. */
export function hashKey(s: string): string {
  const one = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  return one(0x811c9dc5) + one(0x050c5d1f);
}

function summarise(
  source: ImportSource,
  weeks: ImportWeeks,
  windowStart: number,
  windowEndMs: number,
  raw: ImportBlock[],
  previous: ReadonlySet<string>,
  rest: Pick<ImportPreview, "unreadable" | "left" | "capped" | "unsupported" | "calendarNames">,
  /** Days with something left out, and for a rota the days it speaks of. */
  known: { open: string[]; days?: string[] },
): ImportPreview {
  // Dedupe: the same hash twice, then exact same start + end (two calendars with one meeting).
  const seen = new Set<string>();
  const spans = new Set<string>();
  let duplicates = 0;
  const kept: ImportBlock[] = [];
  for (const b of [...raw].sort((a, z) => a.start - z.start || a.end - z.end)) {
    const span = `${b.start}-${b.end}`;
    if (seen.has(b.hash) || spans.has(span)) {
      duplicates++;
      continue;
    }
    seen.add(b.hash);
    spans.add(span);
    kept.push(b);
  }
  const truncated = kept.length > MAX_BLOCKS;
  const blocks = kept.slice(0, MAX_BLOCKS);
  const alreadyImported = blocks.filter((b) => previous.has(b.hash)).length;
  const nWeeks = Math.max(1, Math.round((windowEndMs - windowStart) / WEEK));
  const perWeek = Array.from({ length: nWeeks }, (_, i) => ({ start: windowStart + i * WEEK, blocks: 0, hours: 0 }));
  for (const b of blocks) {
    const i = Math.min(nWeeks - 1, Math.max(0, Math.floor((b.start - windowStart) / WEEK)));
    perWeek[i].blocks++;
    perWeek[i].hours += (b.end - b.start) / 3_600_000;
  }
  for (const w of perWeek) w.hours = Math.round(w.hours * 10) / 10;
  // Cut at the limit, what comes after the last block that is kept isn't known either.
  const inWindow = daysOf(windowStart, truncated ? blocks[blocks.length - 1].end : windowEndMs);
  const open = new Set(known.open.filter((d) => inWindow.includes(d)));
  const said = known.days && [...known.days].sort();
  // A row whose date couldn't be read may be about any day the rota skips.
  const isSaid = (d: string) => !said || (rest.unreadable.bad_date ? said.includes(d) : said.length > 0 && d >= said[0] && d <= said[said.length - 1]);
  const unreadableTotal = Object.values(rest.unreadable).reduce((a, n) => a + (n ?? 0), 0);
  return {
    source,
    weeks,
    windowStart,
    windowEnd: windowEndMs,
    blocks,
    from: blocks.length ? blocks[0].start : null,
    to: blocks.length ? Math.max(...blocks.map((b) => b.end)) : null,
    perWeek,
    duplicates,
    alreadyImported,
    unreadableTotal,
    truncated,
    freeDays: inWindow.filter((d) => isSaid(d) && !open.has(d)),
    openDays: open.size,
    lastDay: said?.length ? said[said.length - 1] : null,
    ...rest,
  };
}

/** An .ics text → preview. Throws IcsImportError for a file that isn't a calendar. */
export function previewIcs(
  text: string,
  o: { windowStart: number; windowEnd: number; weeks: ImportWeeks; toggles?: ImportToggles; previous?: ReadonlySet<string>; zone?: string },
): ImportPreview {
  const t = o.toggles ?? BUSY_ONLY;
  const r: IcsReadResult = readIcs(text, o.windowStart, o.windowEnd, { floating: o.zone });
  const isKept = (i: IcsInstance) => (i.allDay ? t.allDay : i.show === "busy" || (i.show === "tentative" && t.tentative) || (i.show === "free" && t.free));
  // An all-day entry (a holiday, a birthday) or a maybe that isn't counted as busy doesn't make the day free. An hour the calendar itself calls free does.
  const open = [...r.unread, ...r.instances.filter((i) => !isKept(i) && (i.allDay || i.show === "tentative"))].flatMap((i) => daysOf(i.start, i.end));
  const raw: ImportBlock[] = r.instances
    .filter(isKept)
    .map((i) => ({ start: i.start, end: i.end, hash: hashKey(`ics|${i.key}`) }));
  return summarise("ics", o.weeks, o.windowStart, o.windowEnd, raw, o.previous ?? new Set(), {
    unreadable: { ...r.unreadable },
    left: {
      allDay: t.allDay ? 0 : r.series.allDay,
      tentative: t.tentative ? 0 : r.series.tentative,
      free: t.free ? 0 : r.series.free,
      cancelled: r.cancelled,
      offDays: 0,
    },
    capped: r.capped,
    unsupported: r.unsupportedRepeats,
    calendarNames: r.calendarNames,
  }, { open });
}

/** A CSV rota → preview, or the mapping question when something can't be told for sure. */
export function previewCsv(
  text: string,
  o: { windowStart: number; windowEnd: number; weeks: ImportWeeks; mapping?: RotaMapping; previous?: ReadonlySet<string>; zone?: string },
): ImportPreview | Extract<RotaRead, { status: "needs_mapping" }> {
  const r = readRotaCsv(text, o.mapping);
  if (r.status === "needs_mapping") return r;
  const raw: ImportBlock[] = [];
  for (const sh of r.shifts) {
    const iv = shiftInterval(sh, o.zone);
    if (!(iv.end > iv.start) || iv.end <= o.windowStart || iv.start >= o.windowEnd) continue;
    raw.push({ start: Math.max(iv.start, o.windowStart), end: Math.min(iv.end, o.windowEnd), hash: hashKey(`csv|${sh.date}|${sh.from}|${sh.to}`) });
  }
  return summarise("csv", o.weeks, o.windowStart, o.windowEnd, raw, o.previous ?? new Set(), {
    unreadable: { ...r.unreadable },
    left: { allDay: 0, tentative: 0, free: 0, cancelled: 0, offDays: r.offDays },
    capped: 0,
    unsupported: 0,
    calendarNames: [],
  }, { open: r.unread, days: r.days });
}

/** Busy intervals to keep: overlapping or touching blocks become one (a night shift stays one block). */
export function keptIntervals(p: ImportPreview): BusyInterval[] {
  return mergeIntervals(p.blocks);
}

/** Bucket for the aggregate import count: never the exact number. */
export function countBucket(n: number): "0" | "1-9" | "10-49" | "50-199" | "200+" {
  return n <= 0 ? "0" : n < 10 ? "1-9" : n < 50 ? "10-49" : n < 200 ? "50-199" : "200+";
}
