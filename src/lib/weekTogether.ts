/**
 * The week as "Today together" and its sheet read it (WCW-261): the points of the spaces in view, last week's, and the weeks in
 * a row over every space (they are about you, not about one of them). Plus the number seen last on this phone, so it climbs from
 * there when you come back.
 */
import { useSyncExternalStore } from "react";
import { addDays, isoFromMs } from "./dates";
import { ASK_WINDOW_MS, sameWeek, streakState, type Streak } from "./domain/kept";
import { answerLine } from "./domain/planAnswers";
import { weekDays, weekScore, type WeekScore } from "./domain/score";
import { isPaused, pauseTurn, SEEN, watchPause } from "./kept";
import { pausedDays } from "./lowDay";
import { keptLog } from "./planAnswer";
import { ME, type CalEvent, type State } from "./store";

export interface Week { score: WeekScore; /** last week's points */ last: number; run: Streak; isPaused: boolean; /** somebody can still say how a plan of last week was */ isLastOpen: boolean }

export function weekTogether(s: State, spaces: ReadonlySet<string>, today: string): Week {
  const log = keptLog(s), points = (day: string) => weekScore(s.activity, spaces, day, isoFromMs, s.events);
  return { score: points(today), last: points(addDays(today, -7)).total, run: streakState(log, today, pausedDays(log, s)), isPaused: isPaused(today), isLastOpen: isLastOpen(s, Date.now(), today) };
}

/** Nobody has said yet how a plan of last week was, in any space: then nothing is said about that week either. */
export function isLastOpen(s: State, now: number, today: string): boolean {
  const shared = new Set(s.spaces.filter((x) => x.members.some((m) => m.id !== ME)).map((x) => x.id)), last = addDays(today, -7);
  return weekPlans(s, shared, now).some((e) => sameWeek(isoFromMs(e.start), last) && !answerLine(s.activity, e));
}

/** The plans the week page asks about: what has begun here in the last days, newest first. Not one I said I can't come to. */
export const weekPlans = (s: State, spaces: ReadonlySet<string>, now: number): CalEvent[] =>
  s.events.filter((e) => spaces.has(e.spaceId) && e.start <= now && now - e.end <= ASK_WINDOW_MS && e.rsvp?.[ME] !== "no").sort((a, b) => b.start - a.start);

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
