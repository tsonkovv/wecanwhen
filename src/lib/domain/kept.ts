/**
 * Kept plans (WCW-159): after a shared plan has passed, Today asks once "Did it
 * happen?". Yes counts toward a gentle weekly streak (weeks in a row with at
 * least one kept plan); No offers a new time, never a scolding, and never
 * breaks the streak. Answers live on this device only. No framework imports.
 * Roadmap C3: "We moved it" is a third answer (neither kept nor missed); C2: a
 * paused week is skipped by the streak, never counted, never breaking it.
 */
export type KeptAnswer = "kept" | "moved" | "missed";
export interface KeptEntry { a: KeptAnswer; /** the plan's day, "YYYY-MM-DD" */ day: string }
export type KeptLog = Record<string, KeptEntry>;

interface PlanLike { id: string; spaceId: string; title: string; start: number; end: number }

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
  const kept = new Set(Object.values(log).filter((e) => e.a === "kept").map((e) => weekOf(e.day)));
  const skip = new Set(paused.filter(isISO).map(weekOf));
  let w = weekOf(today);
  if (!kept.has(w)) w -= 1;
  let n = 0;
  for (let guard = 0; guard < 60; guard++) {
    if (kept.has(w)) n++;
    else if (!skip.has(w)) break;
    w--;
  }
  return n;
}

const isISO = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

/** The same week (Monday-based) as `day`? Used for "this week is paused". */
export const sameWeek = (a: string, b: string) => weekOf(a) === weekOf(b);

/** Paused weeks, kept as any day of the week; old ones dropped like answers. */
export function readPaused(raw: string | null, today: string): string[] {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter(isISO).filter((d) => weekOf(d) >= weekOf(today) - 26) : [];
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
  const hours = Math.round(inMonth.filter((p) => log[p.id]?.a !== "missed").reduce((h, p) => h + (p.end - p.start) / 3_600_000, 0));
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
