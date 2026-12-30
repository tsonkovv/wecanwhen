/**
 * Did a plan happen? One answer for everybody in the space (WCW-261, "one system, not three"). What people said stands in the
 * history that already syncs (./activity.ts, list `plans`): a line is only ever added, and the newest one counts, so two phones
 * agree whatever order the lines come in. The weeks in a row, the Sunday minute, the month and the week's points (./score.ts)
 * all read it from here. No framework imports.
 */
import type { Activity } from "./activity";
import { sameWeek, type KeptAnswer, type KeptLog } from "./kept";

/** The person holding this phone, as in the store and in sync. */
const ME = "me";
type DayOf = (ms: number) => string;
interface PlanLike { id: string; start: number; end?: number; rsvp?: Record<string, string> }

const later = (a: Activity, b: Activity) => a.at > b.at || (a.at === b.at && a.id > b.id);
const isAnswer = (a: Activity["action"]): a is KeptAnswer => a === "kept" || a === "moved" || a === "missed";

/** When the plan was that a line is about; a line without it is about the day it was written. */
const planTime = (l: Activity) => { const at = l.was ? Date.parse(l.was) : NaN; return Number.isFinite(at) ? at : undefined; };
const timeOf = (l: Activity) => planTime(l) ?? l.at;

/**
 * By plan and day, the newest word on it. A plan that moved on after it happened has more than one day. But where a later word
 * is about a time before the earlier "It happened" was said, the day was put right since: that is the same evening, and the
 * earlier word is no longer about anything. (An evening that moved or didn't happen on a day is true for that day all the same.)
 */
export function saidByDay(lines: readonly Activity[], dayOf: DayOf): Map<string, Map<string, Activity>> {
  const out = new Map<string, Map<string, Activity>>();
  for (const l of lines) {
    if (l.list !== "plans") continue;
    const days = out.get(l.itemId) ?? new Map<string, Activity>(), day = dayOf(timeOf(l)), was = days.get(day);
    if (!was || later(l, was)) days.set(day, l);
    out.set(l.itemId, days);
  }
  for (const [id, days] of out) {
    if (days.size < 2) continue;
    const all = lines.filter((l) => l.list === "plans" && l.itemId === id);
    for (const [day, l] of [...days]) if (l.action === "kept" && all.some((y) => later(y, l) && timeOf(y) <= l.at && dayOf(timeOf(y)) !== day)) days.delete(day);
  }
  return out;
}

/** The newest word on a plan, and whether it is still about the time the plan has now. */
const newest = (days: Iterable<Activity>) => [...days].reduce((x, y) => (later(y, x) ? y : x));
/** "It happened" stands when only its day was put right; an evening that moved, or didn't happen, may have happened at the new time. */
const stands = (l: Activity, plan: PlanLike | undefined) => l.action !== "reopened" && (!plan || (l.at >= plan.start && (l.action === "kept" || (planTime(l) ?? plan.start) === plan.start)));

/**
 * The answers as the rest of the app reads them. `device`: this phone's own notes, from before answers were shared or from
 * where they can't be; the first line about a plan replaces its note. An answer from before the plan got a later time stays
 * true for its day, and the plan is asked about again. A plan I said I can't come to is not one of mine.
 */
export function keptLogWith(device: KeptLog, lines: readonly Activity[], plans: readonly PlanLike[], dayOf: DayOf): KeptLog {
  const said = saidByDay(lines, dayOf);
  if (!said.size) return device;
  const byId = new Map(plans.map((p) => [p.id, p]));
  const out: KeptLog = Object.fromEntries(Object.entries(device).filter(([id]) => !said.has(id)));
  for (const [id, days] of said) {
    const plan = byId.get(id), top = newest(days.values());
    if (plan?.rsvp?.[ME] === "no") continue;
    for (const [day, l] of days) {
      if (!isAnswer(l.action)) continue;
      const isNow = l === top && stands(l, plan), to = isNow && l.action === "kept" && plan?.end ? dayOf(plan.end - 1) : day;
      out[isNow ? id : `${id}|${day}`] = { a: l.action, day, ...(to > day && !sameWeek(day, to) ? { to } : {}) };
    }
  }
  return out;
}

/** What people said about this plan at the time it has now, and who said it last; or nothing. */
export function answerLine(lines: readonly Activity[], plan: PlanLike): (Activity & { action: KeptAnswer }) | undefined {
  const mine = lines.filter((l) => l.list === "plans" && l.itemId === plan.id);
  if (!mine.length) return undefined;
  const top = newest(mine);
  return stands(top, plan) && isAnswer(top.action) ? (top as Activity & { action: KeptAnswer }) : undefined;
}
export const answerFor = (lines: readonly Activity[], plan: PlanLike): KeptAnswer | undefined => answerLine(lines, plan)?.action;

