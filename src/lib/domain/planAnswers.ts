/**
 * Did a plan happen? One answer for everybody in the space (WCW-261, "one system, not three"). What people said stands in the
 * history that already syncs (./activity.ts, list `plans`): a line is only ever added, and the newest one counts, so two phones
 * agree whatever order the lines come in. The weeks in a row, the Sunday minute, the month and the week's points (./score.ts)
 * all read it from here. No framework imports.
 */
import type { Activity } from "./activity";
import { ASK_WINDOW_MS, sameWeek, weeksFrom, type KeptAnswer, type KeptLog } from "./kept";

/** The person holding this phone, as in the store and in sync. */
const ME = "me";
type DayOf = (ms: number) => string;
export interface PlanLike { id: string; start: number; end?: number; rsvp?: Record<string, string> }

const later = (a: Activity, b: Activity) => a.at > b.at || (a.at === b.at && a.id > b.id);
const isAnswer = (a: Activity["action"]): a is KeptAnswer => a === "kept" || a === "moved" || a === "missed";

/** A night belongs to its evening: what ends before six in the morning ended the day before. */
const NIGHT_MS = 6 * 3_600_000;
const lastDay = (end: number, dayOf: DayOf) => dayOf(end - NIGHT_MS - 1);
/** What a line keeps of when the plan was: its start, and its end too where it went on into another day. */
export const planWas = (p: { start: number; end: number }, dayOf: DayOf) =>
  [p.start, ...(lastDay(p.end, dayOf) > dayOf(p.start) ? [p.end] : [])].map((t) => new Date(t).toISOString()).join("/");
const timesOf = (l: Activity) => (l.was ?? "").split("/").map((x) => { const t = Date.parse(x); return Number.isFinite(t) ? t : undefined; });
/** When the plan was that a line is about; a line without it is about the day it was written. */
const planTime = (l: Activity) => timesOf(l)[0];
const timeOf = (l: Activity) => planTime(l) ?? l.at;

/**
 * By plan and day, the newest word on it. A plan that moved on after it happened has more than one day. But where a later word
 * is about a time before the earlier "It happened" was said, the day was put right since: that is the same evening, and the
 * earlier word is no longer about anything. (An evening that moved or didn't happen on a day is true for that day all the same.)
 * `plans`: one whose day was put right after "It happened" counts where it stands now.
 */
export function saidByDay(lines: readonly Activity[], dayOf: DayOf, plans: readonly PlanLike[] = []): Map<string, Map<string, Activity>> {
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
  for (const p of plans) {
    const days = out.get(p.id);
    if (!days) continue;
    const [day, l] = [...days].reduce((x, y) => (later(y[1], x[1]) ? y : x));
    if (l.action !== "kept" || !stands(l, p) || dayOf(p.start) === day) continue;
    days.delete(day);
    days.set(dayOf(p.start), l);
  }
  return out;
}

/** The newest word on a plan, and whether it is still about the time the plan has now. */
const newest = (days: Iterable<Activity>) => [...days].reduce((x, y) => (later(y, x) ? y : x));
/** "It happened" stands when only its day was put right; an evening that moved, or didn't happen, may have happened at the new time. */
const stands = (l: Activity, plan: PlanLike | undefined) => l.action !== "reopened" && (!plan || (l.at >= plan.start && (l.action === "kept" || (planTime(l) ?? plan.start) === plan.start)));

/**
 * The answers as the rest of the app reads them. `device`: this phone's own notes, from before answers were shared or from
 * where they can't be; the first line about a plan replaces its note, unless the plan has moved on since to a later week: then
 * the note is about an evening of its own. An answer from before the plan got a later time stays true for its day, and the plan
 * is asked about again. A plan I said I can't come to is not one of mine.
 */
export function keptLogWith(device: KeptLog, lines: readonly Activity[], plans: readonly PlanLike[], dayOf: DayOf): KeptLog {
  const said = saidByDay(lines, dayOf, plans);
  if (!said.size) return device;
  const byId = new Map(plans.map((p) => [p.id, p]));
  // Beside an answer of my own a note is that answer, whatever the plan's day has become.
  const mine = new Set(lines.filter((l) => l.list === "plans" && l.by === ME).map((l) => l.itemId));
  const isEarlier = (id: string, day: string) => !mine.has(id) && [...said.get(id)!.keys()].every((d) => day < d && !sameWeek(day, d));
  const out: KeptLog = Object.fromEntries(Object.entries(device).flatMap(([id, e]) => (!said.has(id) ? [[id, e]] : isEarlier(id, e.day) ? [[`${id}|${e.day}`, e]] : [])));
  for (const [id, days] of said) {
    const plan = byId.get(id), top = newest(days.values());
    if (plan?.rsvp?.[ME] === "no") continue;
    for (const [day, l] of days) {
      if (!isAnswer(l.action)) continue;
      const isNow = l === top && stands(l, plan), end = (isNow && plan?.end) || timesOf(l)[1], to = end ? lastDay(end, dayOf) : day;
      out[isNow ? id : `${id}|${day}`] = { a: l.action, day, ...(to > day && !sameWeek(day, to) ? { to } : {}) };
    }
  }
  return out;
}

/**
 * A day of every week that a plan over several weeks has been on, while nobody has said yet how it was: those weeks wait for the
 * answer. It is asked for once the plan is over, and for as long as that.
 */
export const waitingDays = (plans: readonly PlanLike[], lines: readonly Activity[], now: number, dayOf: DayOf): string[] => plans.flatMap((p) => {
  if (!p.end || p.start > now || now - p.end > ASK_WINDOW_MS || p.rsvp?.[ME] === "no") return [];
  const from = dayOf(p.start), to = lastDay(p.end, dayOf), today = dayOf(now);
  return to <= from || sameWeek(from, to) || answerLine(lines, p) ? [] : weeksFrom(from, to < today ? to : today);
});

/** What people said about this plan at the time it has now, and who said it last; or nothing. */
export function answerLine(lines: readonly Activity[], plan: PlanLike): (Activity & { action: KeptAnswer }) | undefined {
  const mine = lines.filter((l) => l.list === "plans" && l.itemId === plan.id);
  if (!mine.length) return undefined;
  const top = newest(mine);
  return stands(top, plan) && isAnswer(top.action) ? (top as Activity & { action: KeptAnswer }) : undefined;
}
export const answerFor = (lines: readonly Activity[], plan: PlanLike): KeptAnswer | undefined => answerLine(lines, plan)?.action;

