/**
 * Repeating tasks ("bins every Tuesday", WCW-031). No framework imports.
 *
 * A repeating task is one row that moves forward when it is ticked off: its
 * due date jumps to the next occurrence and, if people take turns, the next
 * person in the rotation becomes the owner. One row per chore means no
 * duplicate copies on other devices and nothing extra to sync.
 *
 * Occurrences are counted from `start` (the first due date), so "every month
 * on the 31st" stays on the 31st where the month has one instead of drifting
 * to the 28th after February.
 */

export type RepeatUnit = "day" | "week" | "month";

export interface Repeat {
  every: RepeatUnit;
  /** 1 = every week, 2 = every other week, … */
  interval: number;
  /** First due date, "YYYY-MM-DD". */
  start: string;
  /** Member ids that take turns, in order. Absent = the owner stays the same. */
  rotate?: string[];
  /**
   * Count the next one from the day this one was done (a check-up, a boiler service) instead of
   * from its date (insurance). An older app ignores it and keeps the date (WCW-224).
   */
  fromDone?: boolean;
}

export const REPEAT_UNITS: RepeatUnit[] = ["day", "week", "month"];
export const MAX_INTERVAL = 52;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a calendar date (no time zone involved). */
function dayNumber(iso: string): number {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`not a date: ${iso}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000;
}

function fromDayNumber(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

const monthIndex = (iso: string) => +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1);

/** start + k months, keeping the start's day where the month has it (31 Jan → 28/29 Feb → 31 Mar). */
function addMonths(start: string, k: number): string {
  const m = ISO.exec(start)!;
  const total = +m[1] * 12 + (+m[2] - 1) + k;
  const y = Math.floor(total / 12);
  const mo = total % 12;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const d = Math.min(+m[3], last);
  return `${String(y).padStart(4, "0")}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The k-th occurrence (k = 0 is the start). */
export function occurrence(r: Repeat, k: number): string {
  if (r.every === "month") return addMonths(r.start, k * r.interval);
  const step = r.every === "week" ? 7 * r.interval : r.interval;
  return fromDayNumber(dayNumber(r.start) + k * step);
}

/**
 * Next due date after ticking the task off on `today`: the first occurrence
 * after both the current due date and today. Ticking early (Monday for
 * Tuesday's bins) moves to next Tuesday; ticking late skips the missed weeks
 * instead of leaving a pile of overdue copies. With `fromDone` it is one whole
 * interval from today, whatever the old date was.
 */
export function nextDue(r: Repeat, due: string | undefined, today: string): string {
  if (r.fromDone) return occurrence({ ...r, start: today }, 1);
  const after = due && due > today ? due : today;
  const gap = dayNumber(after) - dayNumber(r.start);
  if (gap < 0) return r.start; // first occurrence is still ahead
  let k: number;
  if (r.every === "month") {
    // occurrence k - 1 falls in an earlier month than `after`, so only later ones can qualify
    const months = monthIndex(after) - monthIndex(r.start);
    k = Math.max(1, Math.floor(months / r.interval));
    while (occurrence(r, k) <= after) k++;
  } else {
    const step = r.every === "week" ? 7 * r.interval : r.interval;
    k = Math.floor(gap / step) + 1;
  }
  return occurrence(r, k);
}

/**
 * Who owns the next turn. Skips people no longer in the space; returns the
 * current owner when nobody in the rotation is left.
 */
export function nextAssignee(r: Repeat, current: string | undefined, memberIds: string[]): string | undefined {
  const order = (r.rotate ?? []).filter((id) => memberIds.includes(id));
  if (order.length === 0) return current;
  const at = current ? order.indexOf(current) : -1;
  return order[(at + 1) % order.length];
}

/** "Every week", "Every 2 weeks", "Every month". */
export function repeatLabel(r: Pick<Repeat, "every" | "interval">): string {
  if (r.interval === 1) return `Every ${r.every}`;
  return `Every ${r.interval} ${r.every}s`;
}

/** Short form for list rows: "Daily", "Weekly", "Monthly", "Every 2 weeks". */
export function repeatShort(r: Pick<Repeat, "every" | "interval">): string {
  if (r.interval === 1) return { day: "Daily", week: "Weekly", month: "Monthly" }[r.every];
  return repeatLabel(r);
}

export function isRepeat(x: unknown): x is Repeat {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const r = x as Record<string, unknown>;
  return (
    REPEAT_UNITS.includes(r.every as RepeatUnit) &&
    Number.isSafeInteger(r.interval) && (r.interval as number) >= 1 && (r.interval as number) <= MAX_INTERVAL &&
    typeof r.start === "string" && ISO.test(r.start) &&
    (r.rotate === undefined || r.rotate === null || (Array.isArray(r.rotate) && r.rotate.every((id) => typeof id === "string")))
  );
}
