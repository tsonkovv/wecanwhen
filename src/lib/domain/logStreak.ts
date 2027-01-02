/**
 * Logging streak (WCW-223, Plamen 2026-12-24: "add also logging streak with reward system"): the
 * days in a row you logged something in your planner, and the stamps that come with it. Pure, no
 * framework imports; unit-tested in logStreak.test.ts.
 *
 * It forgives, like the weekly streak (WCW-D119): a missed day is covered by a day off. You start
 * with one and earn another for every seven logged days, two at most. When none is left the count
 * starts again without a word; your longest run and your stamps stay yours.
 */

/** Stamps, by the length of the run that earns them. Keys are kept on the device: never rename one. */
export const REWARDS = [
  { id: "sprout", at: 3 },
  { id: "cups", at: 7 },
  { id: "lantern", at: 14 },
  { id: "moon", at: 30 },
  { id: "table", at: 60 },
  { id: "oak", at: 100 },
] as const;
export type Reward = (typeof REWARDS)[number];
export type RewardId = Reward["id"];

/** A new run starts with this many days off, */
export const OFF_START = 1;
/** earns one more for this many logged days in a row, */
export const OFF_EVERY = 7;
/** and never holds more than this many. */
export const OFF_MAX = 2;
/** Logged days kept on the device: more than the longest stamp needs. */
const KEEP_DAYS = 400;

/** logged; off = missed and covered; open = today, nothing yet; none = missed, or before you began. */
export type LogMark = "logged" | "off" | "open" | "none";

/** The day each stamp was earned, by its number of days. */
export type Earned = Partial<Record<number, string>>;

export interface LogStreak {
  /** Logged days in a row. A covered day keeps the run and adds nothing. */
  days: number;
  /** Something is logged today already. */
  today: boolean;
  best: number;
  /** Days off left. */
  off: number;
  earned: Earned;
  marks: ReadonlyMap<string, LogMark>;
}

const isISO = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
const num = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const isoOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

/** The streak on `today`. `kept` is what the device remembers from days it no longer holds. */
export function logStreak(days: readonly string[], today: string, kept: { best?: number; earned?: Earned; /** Low-battery days (WCW-260): a day off that costs none. */ rest?: readonly string[] } = {}): LogStreak {
  const end = num(today);
  const logged = new Set(days.filter(isISO).map(num).filter((n) => n <= end));
  const rest = new Set((kept.rest ?? []).filter(isISO).map(num));
  const marks = new Map<string, LogMark>();
  const earned: Earned = { ...kept.earned };
  let run = 0;
  let off = OFF_START;
  let best = kept.best ?? 0;
  for (let n = logged.size ? Math.min(...logged) : end; n <= end; n++) {
    let mark: LogMark;
    if (logged.has(n)) {
      mark = "logged";
      if (++run % OFF_EVERY === 0) off = Math.min(OFF_MAX, off + 1);
      best = Math.max(best, run);
      const hit = REWARDS.find((r) => r.at === run);
      if (hit && !earned[hit.at]) earned[hit.at] = isoOf(n);
    } else if (n === end) mark = "open";
    else if (run && rest.has(n)) mark = "off";
    else if (run && off) { mark = "off"; off--; }
    else { mark = "none"; run = 0; off = OFF_START; }
    marks.set(isoOf(n), mark);
  }
  return { days: run, today: logged.has(end), best, off, earned, marks };
}

/** The last `n` days up to `last`, oldest first. */
export function logRow(st: LogStreak, last: string, n: number): { day: string; mark: LogMark }[] {
  return Array.from({ length: n }, (_, i) => isoOf(num(last) - n + 1 + i)).map((day) => ({ day, mark: st.marks.get(day) ?? "none" }));
}

/** The first stamp you don't have yet. */
export const nextReward = (st: Pick<LogStreak, "earned">): Reward | undefined => REWARDS.find((r) => !st.earned[r.at]);

/** Logged days still to go to it, or null with every stamp earned. */
export function daysToNext(st: Pick<LogStreak, "earned" | "days">): number | null {
  const next = nextReward(st);
  return next ? next.at - st.days : null;
}

/** What you put in the planner. The history (activity) follows from these, so it never counts by itself. */
const LISTS = ["events", "availability", "tasks", "shopping", "notes", "polls", "expenses", "settlements", "budgets", "meals", "mealTemplates"] as const;
type Lists = { spaces: unknown } & Record<(typeof LISTS)[number], readonly { id?: unknown }[]>;

/** Did this change add, change or tick off something? Removing things and looking after spaces don't count. */
export function logsSomething(prev: Lists, next: Lists): boolean {
  if (prev.spaces !== next.spaces) return false;
  return LISTS.some((list) => {
    if (prev[list] === next[list]) return false;
    const before = new Map(prev[list].map((x) => [x.id, x]));
    return next[list].some((x) => before.get(x.id) !== x);
  });
}

interface Stamped { createdAt?: number; by?: string; addedBy?: string; doneBy?: string; doneAt?: number; editedBy?: string; editedAt?: number }

/** In the history, but nothing was put in the planner. */
const TAKEN_OUT = ["removed", "cleared", "reopened"];

/** Days that carry your name in the planner already, so the streak starts from what you did, on a second device too. */
export function daysFound(s: { tasks: readonly Stamped[]; shopping: readonly Stamped[]; activity: readonly { by: string; at: number; action: string }[] }, me: string, dayOf: (ms: number) => string): string[] {
  const at: (number | undefined)[] = s.activity.filter((a) => a.by === me && !TAKEN_OUT.includes(a.action)).map((a) => a.at);
  for (const x of [...s.tasks, ...s.shopping]) {
    if ((x.by ?? x.addedBy) === me) at.push(x.createdAt);
    if (x.doneBy === me) at.push(x.doneAt);
    if (x.editedBy === me) at.push(x.editedAt);
  }
  return [...new Set(at.filter((ms): ms is number => typeof ms === "number" && ms > 0).map(dayOf))].sort();
}

/** Both lists of days in one, sorted; the first list itself when the second adds nothing. */
export function mergeDays(have: string[], more: readonly string[], today: string): string[] {
  const end = num(today);
  const known = new Set(have);
  const add = more.filter((d) => isISO(d) && !known.has(d) && num(d) <= end && num(d) > end - KEEP_DAYS);
  if (!add.length) return have;
  return [...new Set([...have, ...add])].filter((d) => num(d) > end - KEEP_DAYS).sort();
}

export interface LogStore {
  days: string[];
  best: number;
  earned: Earned;
  /** Stamps you have looked at since you earned them. */
  seen: number[];
}

export function readLogStore(raw: string | null): LogStore {
  let v: Partial<Record<keyof LogStore, unknown>> = {};
  try {
    const x = raw ? JSON.parse(raw) : null;
    if (x && typeof x === "object") v = x;
  } catch { /* unreadable: start again */ }
  const known = (n: unknown) => REWARDS.some((r) => r.at === Number(n));
  return {
    days: Array.isArray(v.days) ? v.days.filter(isISO) : [],
    best: typeof v.best === "number" && v.best > 0 ? Math.floor(v.best) : 0,
    earned: Object.fromEntries(Object.entries(v.earned && typeof v.earned === "object" ? v.earned : {}).filter(([k, day]) => known(k) && isISO(day))),
    seen: Array.isArray(v.seen) ? v.seen.filter((x): x is number => typeof x === "number" && known(x)) : [],
  };
}
