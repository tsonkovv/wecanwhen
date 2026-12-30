/**
 * Together Score (Wave 1, slice 3, WCW-261): what a week together adds up to, Monday to Sunday. An evening that happened is
 * worth most; what you tick off for each other is worth a little. It only ever climbs: nothing is taken away for a plan that
 * moved or didn't happen, and an empty week is just a new week. No framework imports.
 *
 * It is counted from the history everybody in the space has (./activity.ts), never from the lists themselves: those say how a
 * thing stands now, not what was done on Tuesday. So two phones agree as soon as they have the same lines.
 */
import { inOrder, type Activity, type ActivityAction } from "./activity";
import { saidByDay, type PlanLike } from "./planAnswers";

export const PLAN_POINTS = 30;
export const TICK_POINTS = 1;
/** Of a day's shopping no more than this counts, in each space: one big shop is one errand. */
export const SHOP_CAP = 5;
/** An un-tick over midnight still takes back a tick that was this short ago. */
const SLIP_MS = 60 * 60_000;
const TICKS: ReadonlySet<ActivityAction> = new Set<ActivityAction>(["done", "undone", "bought", "unbought"]);

export interface DayPoints { day: string; points: number; /** what was ticked off, of those points */ ticks: number; /** a plan happened that day */ together: boolean }
export interface WeekScore { total: number; /** Monday first */ days: DayPoints[] }

const utc = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
/** The seven days of the week `day` is in, Monday first. */
export function weekDays(day: string): string[] {
  const at = utc(day), monday = at - ((new Date(at).getUTCDay() + 6) % 7) * 86_400_000;
  return Array.from({ length: 7 }, (_, i) => new Date(monday + i * 86_400_000).toISOString().slice(0, 10));
}

/** `spaces`: whose lines count. `day`: any day of the week. `dayOf`: the day a moment falls on where this phone is. `now`: the plans as they stand. */
export function weekScore(lines: readonly Activity[], spaces: ReadonlySet<string>, day: string, dayOf: (ms: number) => string, now: readonly PlanLike[] = []): WeekScore {
  const days = weekDays(day), ticks = new Map(days.map((d) => [d, 0])), plans = new Map<string, number>();
  const tick = (d: string) => { const was = ticks.get(d); if (was !== undefined) ticks.set(d, was + 1); };
  const mine = lines.filter((l) => spaces.has(l.spaceId));

  for (const said of saidByDay(mine, dayOf, now).values()) {
    // The same plan on two days of one week is one evening that moved.
    const first = days.find((d) => said.get(d)?.action === "kept");
    if (first) plans.set(first, (plans.get(first) ?? 0) + 1);
  }

  // One thing at a time, in the order it happened: the days it stayed ticked.
  const things = new Map<string, Activity[]>();
  for (const l of mine) {
    if (l.list === "plans" || !TICKS.has(l.action)) continue;
    const all = things.get(l.itemId);
    if (all) all.push(l); else things.set(l.itemId, [l]);
  }
  const shopping = new Map<string, number>();
  for (const all of things.values()) {
    const stand: Activity[] = [];
    for (const l of all.sort(inOrder)) {
      if (l.action === "done" || l.action === "bought") { stand.push(l); continue; }
      const top = stand[stand.length - 1]; // the tick it takes back; a chore may have had its turn before that
      if (top && (dayOf(top.at) === dayOf(l.at) || l.at - top.at < SLIP_MS)) stand.pop();
    }
    const ticked = new Set(stand.map((l) => dayOf(l.at)));
    const { list, spaceId } = all[0];
    for (const d of ticked) {
      if (list !== "shopping") { tick(d); continue; }
      const key = `${spaceId}|${d}`, n = shopping.get(key) ?? 0;
      shopping.set(key, n + 1);
      if (n < SHOP_CAP) tick(d);
    }
  }
  const out = days.map((day) => {
    const n = ticks.get(day)! * TICK_POINTS, happened = plans.get(day) ?? 0;
    return { day, points: n + happened * PLAN_POINTS, ticks: n, together: happened > 0 };
  });
  return { total: out.reduce((n, d) => n + d.points, 0), days: out };
}
