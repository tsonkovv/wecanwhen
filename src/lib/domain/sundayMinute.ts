/**
 * Sunday minute (WCW-160, App v2 brief): an opt-in weekly check. On Sundays Today
 * offers it once; with a yes, each Sunday it asks you to pick one plan for the
 * coming week, and steps aside once there is one. No framework imports.
 */
import { weekSunday } from "./simplify";
export type SundayStep = "offer" | "pick" | "set" | null;

export function sundayStep(o: { today: string; weekday: number; pref: boolean | null; done: string | null; hasCompany: boolean; /** there is, or was, a plan together */ hadPlan: boolean; plansAhead: number; flexible?: boolean }): SundayStep {
  if (!o.hasCompany || o.pref === false) return null;
  // Shift workers (WCW-185, item 7): with a yes, the minute waits for their first open of
  // the week instead of Sunday only. Once a week, and only while the week has no plan yet.
  if (o.weekday !== 0) {
    if (!o.flexible || o.pref !== true) return null;
    if (o.done && o.done >= weekSunday(o.today, o.weekday)) return null;
    return o.plansAhead > 0 ? null : "pick";
  }
  if (o.done === o.today) return null;
  // A habit is offered once there has been something to make a habit of (WCW-252).
  if (o.pref === null) return o.hadPlan ? "offer" : null;
  return o.plansAhead > 0 ? "set" : "pick";
}

/** Plans in shared spaces from tomorrow (Monday) through the next Sunday. */
export function plansAhead<P extends { spaceId: string; start: number }>(plans: P[], shared: Set<string>, from: number, days = 7): P[] {
  const to = new Date(from).setDate(new Date(from).getDate() + days); // days of the calendar: one of them may have 23 hours
  return plans.filter((p) => shared.has(p.spaceId) && p.start >= from && p.start < to).sort((a, b) => a.start - b.start);
}
