import { dayBounds, isoFromMs } from "./dates";
import { resting } from "./domain/remind";
import { weekPlan } from "./plan";
import { inScope, type State } from "./store";

/** What the calendar shows on a day before you open it (WCW-226). */
export interface DayMarks {
  /** Plans that touch the day. */
  plans: number;
  /** Open to-dos due that day; a long-term reminder once it is up (WCW-224). */
  todos: number;
  /** Everyone in one of the spaces on the page is free at the same time, for an hour or more. */
  together: boolean;
}

/** Marks for a run of days, a week or a whole month. `days` follow each other, first to last. */
export function dayMarks(s: State, days: string[], now = Date.now()): Map<string, DayMarks> {
  const events = inScope(s, s.events);
  const today = isoFromMs(now);
  const tasks = inScope(s, s.tasks).filter((t) => !t.done && t.due && !resting(t, today));
  const together = new Set<string>();
  for (const sp of s.spaces) {
    if (sp.kind === "personal" || sp.members.length < 2 || (s.activeSpaceId && sp.id !== s.activeSpaceId)) continue;
    for (let i = 0; i < days.length; i += 7) for (const d of weekPlan(s, sp, days[i], 1, undefined, now)) if (d.confirmed) together.add(d.date);
  }
  return new Map(days.map((day) => {
    const { rangeStart, rangeEnd } = dayBounds(day);
    return [day, {
      plans: events.filter((e) => e.end > rangeStart && e.start < rangeEnd).length,
      todos: tasks.filter((t) => t.due === day).length,
      together: together.has(day),
    }];
  }));
}
