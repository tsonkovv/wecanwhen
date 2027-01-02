import { addDays, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import type { AvailabilityEntry } from "./store";
import type { NewEntry } from "./fill";
import { isRotaShift } from "./domain/rotation";

/**
 * Paint shifts (WCW-056): a person makes their own shift buttons ("stamps"), picks one
 * and taps or drags across a month to paint it on. A painted day is nothing new in the
 * data: it is the ordinary free/busy entry the stamp's times give on that day, so Find
 * time, sync and everyone else's view work unchanged. A day shows a stamp when its
 * entries are exactly what that stamp would paint. Wall-clock times: a night that ends
 * before it starts runs into the next morning, and a clock change keeps 22:00–06:00
 * as 22:00–06:00 (one hour shorter or longer).
 */

export type StampHue = "orange" | "blue" | "purple" | "green" | "yellow" | "pink";
export const STAMP_HUES: StampHue[] = ["orange", "blue", "purple", "green", "yellow", "pink"];

export interface Stamp {
  id: string;
  name: string;
  /** Busy for a shift, free for a day off you're happy to be asked out on. */
  status: "busy" | "free";
  /** "HH:MM"; a `to` at or before `from` ends the next day. */
  from: string;
  to: string;
  hue: StampHue;
}

export const MAX_STAMPS = 8;
export const MAX_STAMP_NAME = 12;

/** A starting set a person edits to match their own rota. */
export const STARTER_STAMPS: Stamp[] = [
  { id: "early", name: "Early", status: "busy", from: "06:00", to: "14:00", hue: "yellow" },
  { id: "late", name: "Late", status: "busy", from: "14:00", to: "22:00", hue: "orange" },
  { id: "night", name: "Night", status: "busy", from: "22:00", to: "06:00", hue: "blue" },
  { id: "off", name: "Off", status: "free", from: "08:00", to: "22:00", hue: "green" },
];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Keeps only well-formed stamps (storage can hold anything), at most MAX_STAMPS. */
export function cleanStamps(raw: unknown): Stamp[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Stamp[] = [];
  const seen = new Set<string>();
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const s = x as Record<string, unknown>;
    if (typeof s.id !== "string" || !s.id || seen.has(s.id)) continue;
    if (typeof s.name !== "string" || !s.name.trim()) continue;
    if (s.status !== "busy" && s.status !== "free") continue;
    if (typeof s.from !== "string" || !HHMM.test(s.from) || typeof s.to !== "string" || !HHMM.test(s.to)) continue;
    const hue = STAMP_HUES.includes(s.hue as StampHue) ? (s.hue as StampHue) : "orange";
    seen.add(s.id);
    out.push({ id: s.id, name: s.name.trim().slice(0, MAX_STAMP_NAME).trim(), status: s.status, from: s.from, to: s.to, hue });
    if (out.length === MAX_STAMPS) break;
  }
  return out;
}

/** True when the stamp runs past midnight into the next day. */
export const overnight = (s: Pick<Stamp, "from" | "to">) => s.to <= s.from;

/** Hours a stamp covers on an ordinary day (24 when from === to). */
export function stampHours(s: Pick<Stamp, "from" | "to">): number {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const d = m(s.to) - m(s.from);
  return (d <= 0 ? d + 1440 : d) / 60;
}

/** Who a stroke paints for; `label` when the space is Pro, so the group sees what it is (WCW-056). */
export interface Target { spaceId: string; memberId: string; label?: boolean }

/** One person's entries in one space that start on a local day: what painting that day replaces. */
export function startingOn(entries: AvailabilityEntry[], t: Target, day: string): AvailabilityEntry[] {
  return entries.filter((a) => a.spaceId === t.spaceId && a.memberId === t.memberId && isoFromMs(a.start) === day);
}

/** The entry a stamp paints on a day, or none on a night the clocks skip those exact times. */
export function stampEntry(stamp: Stamp, t: Target, day: string): NewEntry | null {
  const iv = intervalFrom(day, stamp.from, stamp.to);
  return iv.end > iv.start ? { spaceId: t.spaceId, memberId: t.memberId, status: stamp.status, ...iv, ...(t.label ? { label: stamp.name } : {}) } : null;
}

/** The stamp an entry is exactly what of (same free/busy, same wall-clock times), if any. */
export function stampFor(a: Pick<AvailabilityEntry, "status" | "start" | "end">, stamps: Stamp[]): Stamp | null {
  return stamps.find((s) => s.status === a.status && hhmmFromMs(a.start) === s.from && hhmmFromMs(a.end) === s.to) ?? null;
}

/** Busy for so long that it is a day's work and not an appointment (WCW-252): one of these takes another's place on a day. */
export const LONG_BUSY_MS = 5 * 3_600_000;
const isLongBusy = (a: Pick<AvailabilityEntry, "status" | "start" | "end">) => a.status === "busy" && a.end - a.start >= LONG_BUSY_MS;

/** Can this be called a shift? Free/busy alone doesn't say: only one with a name, or with the hours of a button or a common rota (WCW-252). */
export const isShift = (a: Pick<AvailabilityEntry, "status" | "start" | "end" | "label">, stamps: Stamp[]) =>
  isLongBusy(a) && (!!a.label || !!stampFor(a, stamps) || isRotaShift(hhmmFromMs(a.start), hhmmFromMs(a.end)));

/**
 * Everything painted on a day (WCW-056 stacking): the stamps whose entries start that
 * day, earliest first, and whether anything else (entered another way) starts there too.
 */
export function stampsOn(entries: AvailabilityEntry[], stamps: Stamp[], t: Target, day: string): { stamps: Stamp[]; other: boolean; labels: string[] } {
  const mine = startingOn(entries, t, day).sort((a, b) => a.start - b.start);
  const out: Stamp[] = [];
  const labels: string[] = [];
  let other = false;
  for (const a of mine) {
    const st = stampFor(a, stamps);
    if (st && !out.includes(st)) out.push(st);
    else if (!st) { other = true; if (a.label && !labels.includes(a.label)) labels.push(a.label); }
  }
  // labels: names someone else gave things on their day (Pro spaces only carry them).
  return { stamps: out, other, labels };
}

/**
 * What a day shows in one word: its stamp when exactly one is painted and nothing else,
 * "other" when it holds anything else (several things, or times entered another way),
 * null when empty. The Calendar week strip uses this for its one tag.
 */
export function stampOn(entries: AvailabilityEntry[], stamps: Stamp[], t: Target, day: string): Stamp | "other" | null {
  if (startingOn(entries, t, day).length === 0) return null;
  const on = stampsOn(entries, stamps, t, day);
  return on.stamps.length === 1 && !on.other ? on.stamps[0] : on.stamps[0] ?? "other";
}

export interface Band { top: number; height: number; hue: StampHue | null; status: "busy" | "free" }

/**
 * Where a day's things sit in its calendar cell (WCW-056): the cell is the day from
 * 06:00 to 06:00 next morning (like the Timeline), top to bottom, so a 20:00–22:00 gym
 * fills a slice low down and a night shift the bottom third. Fractions 0..1, free first
 * so busy draws over it; anything not painted with a stamp has no hue.
 */
export function bandsOn(entries: AvailabilityEntry[], stamps: Stamp[], t: Target, day: string): Band[] {
  const start = intervalFrom(day, "06:00", "06:00").start;
  const end = intervalFrom(day, "06:00", "06:00").end;
  const span = end - start;
  return entries
    .filter((a) => a.spaceId === t.spaceId && a.memberId === t.memberId && a.end > start && a.start < end && (a.status === "busy" || a.status === "free"))
    .sort((a, b) => (a.status === b.status ? a.start - b.start : a.status === "free" ? -1 : 1))
    .map((a) => {
      const from = Math.max(a.start, start), to = Math.min(a.end, end);
      return { top: (from - start) / span, height: (to - from) / span, hue: stampFor(a, stamps)?.hue ?? null, status: a.status as "busy" | "free" };
    });
}

export interface PaintStep {
  /** Entries to take away (kept whole, so Undo can put them back with their ids). */
  remove: AvailabilityEntry[];
  add: NewEntry[];
  /** Of `remove`: shifts whose hours are not touched, taken away as a swap. Said, so that both can be kept (WCW-252). */
  beside?: AvailabilityEntry[];
}

/** Less than this between two shifts and nobody works both. Early and Night on one date is a day with two shifts. */
export const REST_MS = 8 * 3_600_000;

/**
 * Paint `stamp` on `day` for every target (null = erase the whole day). Things stack:
 * painting adds the stamp beside what the day already holds, and only takes away what
 * it clashes with in time. A busy stamp inside a free stretch stacks too (a day off
 * with the gym at 20:00); anything else it overlaps is replaced (Early over Late's
 * hours, Off over a shift). A shift also takes the place of another one that ends or
 * starts close to it: Late for Early is a swap, nobody works both (WCW-252). Returns null
 * when nothing would change, so dragging back over a painted day does nothing and costs nothing.
 */
export function paintDay(entries: AvailabilityEntry[], targets: Target[], day: string, stamp: Stamp | null): PaintStep | null {
  const remove: AvailabilityEntry[] = [], beside: AvailabilityEntry[] = [];
  const add: NewEntry[] = [];
  for (const t of targets) {
    const have = startingOn(entries, t, day);
    if (!stamp) { remove.push(...have); continue; }
    const want = stampEntry(stamp, t, day);
    if (!want) continue;
    if (have.some((a) => a.status === want.status && a.start === want.start && a.end === want.end)) continue;
    const isInTheWay = (a: AvailabilityEntry) => a.start < want.end && a.end > want.start && !(a.status === "free" && want.status === "busy");
    const isSwapped = (a: AvailabilityEntry) => !isInTheWay(a) && isLongBusy(a) && isLongBusy(want) && a.start < want.end + REST_MS && a.end > want.start - REST_MS;
    beside.push(...have.filter(isSwapped));
    remove.push(...have.filter((a) => isInTheWay(a) || isSwapped(a)));
    add.push(want);
  }
  return remove.length || add.length ? { remove, add, beside } : null;
}

/** Takes just one stamp off a day (tap it again), leaving the rest of what's painted there. */
export function liftStamp(entries: AvailabilityEntry[], targets: Target[], day: string, stamp: Stamp): PaintStep | null {
  const remove: AvailabilityEntry[] = [];
  for (const t of targets) {
    const want = stampEntry(stamp, t, day);
    if (want) remove.push(...startingOn(entries, t, day).filter((a) => a.status === want.status && a.start === want.start && a.end === want.end));
  }
  return remove.length ? { remove, add: [] } : null;
}

/** Days of the month grid: leading blanks (null) so the first day sits under its weekday. */
export function monthGrid(month: string, weekStart: 0 | 1 | 6): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const count = new Date(y, m, 0).getDate();
  const days = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  return [...Array<null>(lead).fill(null), ...days];
}

/** "YYYY-MM" n months away. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Repeat a rota: the days of one cycle (`cycle` days from `start`) are painted again
 * cycle after cycle until `days` days from `start` are covered. They are the days painted
 * there, or those of the rota that is saved (`saved`): a swapped shift isn't part of it
 * (WCW-252). Only painted days are copied; a day left empty in the cycle leaves its copies
 * as they are. One step, so a single Undo takes the whole repeat back.
 */
export function repeatPattern(entries: AvailabilityEntry[], stamps: Stamp[], targets: Target[], start: string, cycle: number, days: number, saved?: Stamp[][]): PaintStep | null {
  if (targets.length === 0 || cycle < 1 || days <= cycle) return null;
  const remove: AvailabilityEntry[] = [];
  const add: NewEntry[] = [];
  const pattern = saved ?? Array.from({ length: cycle }, (_, i) => stampsOn(entries, stamps, targets[0], addDays(start, i)).stamps);
  for (let i = cycle; i < days; i++) {
    const src = pattern[i % cycle];
    if (src.length === 0) continue;
    // The copy matches the cycle's day exactly: what was there goes, the day's stamps go on.
    const day = addDays(start, i);
    const have = targets.flatMap((t) => startingOn(entries, t, day));
    const want = targets.flatMap((t) => src.map((st) => stampEntry(st, t, day)).filter((x): x is NewEntry => !!x));
    const same = have.length === want.length && want.every((w) => have.some((a) => a.spaceId === w.spaceId && a.status === w.status && a.start === w.start && a.end === w.end));
    if (same) continue;
    remove.push(...have);
    add.push(...want);
  }
  return remove.length || add.length ? { remove, add } : null;
}

/** How many days already hold something that a step puts something else on: said before it is done (WCW-252). */
export const daysReplaced = (step: PaintStep | null): number => {
  const added = new Set(step?.add.map((a) => isoFromMs(a.start)));
  return new Set(step?.remove.map((a) => isoFromMs(a.start)).filter((d) => added.has(d))).size;
};
