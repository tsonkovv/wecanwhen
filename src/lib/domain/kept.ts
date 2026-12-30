/**
 * Kept plans (WCW-159): after a shared plan has passed, Today asks once "Did it
 * happen?". Yes counts toward a gentle weekly streak (weeks in a row with at
 * least one kept plan); No offers a new time, never a scolding, and never
 * breaks the streak. Answers live on this device only. No framework imports.
 * Roadmap C3: "We moved it" is a third answer (neither kept nor missed); C2: a
 * paused week is skipped by the streak, never counted, never breaking it.
 */
export type KeptAnswer = "kept" | "moved" | "missed";
export interface KeptEntry { a: KeptAnswer; /** the plan's day, "YYYY-MM-DD" */ day: string; /** the last day of one that went on into another week */ to?: string }
export type KeptLog = Record<string, KeptEntry>;

interface PlanLike { id: string; spaceId: string; title: string; start: number; end: number; allDay?: boolean }

/** Ask about plans that ended in the last 7 days, newest first, once each. */
export const ASK_WINDOW_MS = 7 * 86_400_000;

export function planToAsk<P extends PlanLike>(plans: P[], sharedSpaceIds: Set<string>, log: KeptLog, now: number, dismissed: string[] = []): P | null {
  const due = plans.filter((p) => sharedSpaceIds.has(p.spaceId) && p.end <= now && now - p.end <= ASK_WINDOW_MS && !log[p.id] && !dismissed.includes(p.id));
  due.sort((a, b) => b.end - a.end);
  return due[0] ?? null;
}

const DAY = 86_400_000;
const utc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
/** Monday-based week number since the epoch (1970-01-01 was a Thursday). */
const weekOf = (iso: string) => Math.floor((utc(iso) / DAY + 3) / 7);

/**
 * Weeks in a row, ending this week or last, with at least one kept plan. A week
 * with nothing kept yet this week doesn't count against you until it is over.
 */
export function streakWeeks(log: KeptLog, today: string, paused: string[] = []): number {
  return streakState(log, today, paused).weeks;
}

/** How one week looks in the streak row: a plan kept, paused, a quiet week the streak covered, this week (still open), or nothing. */
export type WeekMark = "kept" | "paused" | "covered" | "open" | "none";

export interface Streak {
  /** Weeks with a plan kept in the current run (paused and covered weeks don't add). */
  weeks: number;
  /** Last complete week was quiet and is being covered: a plan kept this week carries the streak on. */
  frozen: boolean;
  /** The last 8 weeks, oldest first, this week last. */
  marks: WeekMark[];
}

/** How far back a run is counted, in weeks. What holds it together (pauses, weeks a plan left) is kept as long. */
export const RUN_WEEKS = 60;

/** Weeks-in-a-row milestones worth a small moment (Muse queue item 9). */
export const MILESTONES = [2, 4, 8, 12] as const;

/**
 * The forgiving weekly streak (WCW-199, Muse queue item 9). Weeks with at least one
 * kept plan, Monday-based. Never a daily count, never "broken" in words:
 * - this week counts once a plan is kept; until it ends it never counts against you;
 * - a paused week (Sunday minute) is skipped;
 * - one quiet week is covered on its own (the freeze), as long as the week after it
 *   keeps a plan (the repair) or is this week, still open. Two quiet weeks in a row end
 *   the run, quietly: the number just starts again.
 */
export function streakState(log: KeptLog, today: string, paused: string[] = []): Streak {
  const kept = new Set(Object.values(log).filter((e) => e.a === "kept").map((e) => weekOf(e.day)));
  const skip = new Set(paused.filter(isISO).map(weekOf));
  const cur = weekOf(today);
  const mark = new Map<number, WeekMark>();
  let weeks = 0;
  let frozen = false;
  // Whether the next later week (paused ones aside) kept a plan, or is this week and still open.
  let laterOk = true;
  let ended = false;
  for (let w = cur, guard = 0; guard < RUN_WEEKS && !ended; w--, guard++) {
    if (kept.has(w)) { weeks++; laterOk = true; mark.set(w, "kept"); continue; }
    if (skip.has(w)) { mark.set(w, "paused"); continue; }
    if (w === cur) { mark.set(w, "open"); laterOk = true; continue; }
    if (laterOk) {
      mark.set(w, "covered");
      if (w === cur - 1 && !kept.has(cur)) frozen = true;
      laterOk = false;
      continue;
    }
    ended = true;
  }
  // A covered week with no run behind it covered nothing: show it as a plain quiet week.
  for (const [w, m] of mark) if (m === "covered" && ![...mark].some(([v, x]) => v < w && x === "kept")) mark.set(w, "none");
  const marks: WeekMark[] = [];
  for (let w = cur - 7; w <= cur; w++) marks.push(mark.get(w) ?? (w === cur ? "open" : kept.has(w) ? "kept" : skip.has(w) ? "paused" : "none"));
  return { weeks, frozen: frozen && weeks > 0, marks };
}

/**
 * Days whose weeks never count against the run (WCW-260, Plamen 2026-12-30: "Missed/moved never zeroes any streak"): a plan
 * that moved or didn't happen, low-battery days, and the later weeks of a long holiday together (WCW-261), which counts in its
 * first. Given to `streakState` as paused; a plan kept in such a week counts.
 */
export const gentleDays = (log: KeptLog, low: readonly string[]): string[] => [...Object.values(log).flatMap((e) => (e.a !== "kept" ? [e.day] : e.to ? weeksAfter(e.day, e.to) : [])), ...low];
/** A day of every week after `day`'s, up to the one `to` is in. */
const weeksAfter = (day: string, to: string) => Array.from({ length: Math.min(RUN_WEEKS, Math.max(0, weekOf(to) - weekOf(day))) }, (_, i) => new Date(utc(day) + (i + 1) * 7 * DAY).toISOString().slice(0, 10));

/** The milestone the run stands at now that it went from `before` to `after` weeks, or null. One that was jumped over isn't where it is. */
export const milestoneReached = (before: number, after: number): number | null => (before < after && MILESTONES.some((m) => m === after) ? after : null);

/** The next milestone ahead of `weeks`, or null past the last one. */
export const nextMilestone = (weeks: number): number | null => MILESTONES.find((m) => m > weeks) ?? null;

/** A kept plan this week carried a covered week on (the repair). */
export const repaired = (before: Streak, after: Streak) => before.frozen && !after.frozen && after.weeks > before.weeks;

const isISO = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

/** The same week (Monday-based) as `day`? Used for "this week is paused". */
export const sameWeek = (a: string, b: string) => weekOf(a) === weekOf(b);
export const weeksAgo = (day: string, today: string) => weekOf(today) - weekOf(day);

/** Paused weeks, kept as any day of the week; old ones dropped like answers. */
export function readPaused(raw: string | null, today: string): string[] {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter(isISO).filter((d) => weekOf(d) >= weekOf(today) - RUN_WEEKS) : [];
  } catch {
    return [];
  }
}

/** One month in numbers (roadmap C1): shared plans, how they went, hours together. */
export interface MonthRecap { month: string; plans: number; kept: number; moved: number; hours: number; people: number; streak: number }

export function monthRecap<P extends PlanLike>(plans: P[], members: Map<string, number>, log: KeptLog, month: string, paused: string[] = []): MonthRecap {
  const inMonth = plans.filter((p) => members.has(p.spaceId) && isoOf(p.start).startsWith(month));
  const answers = inMonth.map((p) => log[p.id]?.a);
  const kept = answers.filter((a) => a === "kept").length;
  const hours = Math.round(inMonth.filter((p) => !p.allDay && log[p.id]?.a !== "missed" && log[p.id]?.a !== "moved").reduce((h, p) => h + (p.end - p.start) / 3_600_000, 0));
  const people = Math.max(0, ...inMonth.map((p) => members.get(p.spaceId) ?? 0));
  // Streak as it stood at the end of that month.
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { month, plans: inMonth.length, kept, moved: answers.filter((a) => a === "moved").length, hours, people, streak: streakWeeks(log, last, paused) };
}

const isoOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Last month's recap is offered on Today in the first 7 days of the next month, if it had a shared plan. */
export function recapMonthFor(today: string): string | null {
  const [y, m, d] = today.split("-").map(Number);
  if (d > 7) return null;
  const pm = m === 1 ? 12 : m - 1;
  return `${m === 1 ? y - 1 : y}-${String(pm).padStart(2, "0")}`;
}

export const keptCount = (log: KeptLog) => Object.values(log).filter((e) => e.a === "kept").length;

/** Old answers are dropped after 26 weeks; the streak never looks further back than that. */
export function trimLog(log: KeptLog, today: string): KeptLog {
  const cutoff = weekOf(today) - 26;
  return Object.fromEntries(Object.entries(log).filter(([, e]) => weekOf(e.day) >= cutoff));
}

export function readLog(raw: string | null): KeptLog {
  try {
    const v = raw ? JSON.parse(raw) : {};
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, e]) => {
      const x = e as KeptEntry;
      return !!x && (x.a === "kept" || x.a === "moved" || x.a === "missed") && typeof x.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.day);
    })) as KeptLog;
  } catch {
    return {};
  }
}
