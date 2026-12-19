/**
 * Kept plans (WCW-159): after a shared plan has passed, Today asks once "Did it
 * happen?". Yes counts toward a gentle weekly streak (weeks in a row with at
 * least one kept plan); No offers a new time, never a scolding, and never
 * breaks the streak. Answers live on this device only. No framework imports.
 */
export type KeptAnswer = "kept" | "missed";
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
export function streakWeeks(log: KeptLog, today: string): number {
  const kept = new Set(Object.values(log).filter((e) => e.a === "kept").map((e) => weekOf(e.day)));
  let w = weekOf(today);
  if (!kept.has(w)) w -= 1;
  let n = 0;
  while (kept.has(w)) { n++; w--; }
  return n;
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
      return !!x && (x.a === "kept" || x.a === "missed") && typeof x.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.day);
    })) as KeptLog;
  } catch {
    return {};
  }
}
