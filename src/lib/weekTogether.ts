/**
 * The week as "Today together" and its sheet read it (WCW-261): the points of the spaces in view, last week's, and the weeks in
 * a row over every space (they are about you, not about one of them). Plus the number seen last on this phone, so it climbs from
 * there when you come back.
 */
import { useSyncExternalStore } from "react";
import { addDays, isoFromMs } from "./dates";
import { streakState, type Streak } from "./domain/kept";
import { weekDays, weekScore, type WeekScore } from "./domain/score";
import { isPaused, pauseTurn, SEEN, watchPause } from "./kept";
import { pausedDays } from "./lowDay";
import { keptLog } from "./planAnswer";
import type { State } from "./store";

export interface Week { score: WeekScore; /** last week's points */ last: number; run: Streak; isPaused: boolean }

export function weekTogether(s: State, spaces: ReadonlySet<string>, today: string): Week {
  const log = keptLog(s), points = (day: string) => weekScore(s.activity, spaces, day, isoFromMs);
  return { score: points(today), last: points(addDays(today, -7)).total, run: streakState(log, today, pausedDays(log)), isPaused: isPaused(today) };
}

/** Draws again once a week is paused or goes on, wherever that was tapped. */
export const usePauseTurn = () => useSyncExternalStore(watchPause, pauseTurn, () => 0);

interface Seen { week: string; at: Record<string, number> }
function read(week: string): Seen {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN) ?? "null") as Seen | null;
    if (v?.week === week && v.at && typeof v.at === "object") return v;
  } catch { /* damaged or blocked: nothing was seen */ }
  return { week, at: {} };
}
/** `where`: a space's id, or "all". */
export function seenScore(where: string, day: string): number | undefined {
  const n = read(weekDays(day)[0]).at[where];
  return typeof n === "number" ? n : undefined;
}
export function noteScore(where: string, day: string, n: number) {
  const { week, at } = read(weekDays(day)[0]);
  if (at[where] === n) return;
  try { localStorage.setItem(SEEN, JSON.stringify({ week, at: { ...at, [where]: n } } satisfies Seen)); } catch { /* it just won't climb next time */ }
}
