"use client";
/** The one way a plan is saved (WCW-252), for New plan, Change plan, Find time and "Move it". */
import { noteClash } from "./clashSeen";
import { saidBefore } from "./domain/asks";
import { othersWithAccount } from "./domain/people";
import { forgetBack } from "./lowDay";
import { actions, getState, ME, spaceById, type CalEvent } from "./store";

/** A new plan. Busy hours it lies in were named before it was saved (`BookedNote`), so they aren't news afterwards. */
export function addPlan(e: Omit<CalEvent, "id">): string {
  const id = actions.addEvent(e);
  noteClash({ ...e, id });
  return id;
}

/**
 * The answers that stand at a time (WCW-252). At another time than the plan's only the one of the person who moves it,
 * unless it was "can't": that was said to the old time, like everybody else's answer.
 */
export function answersAt(plan: CalEvent, at: { start: number; end: number }): CalEvent["rsvp"] {
  if (at.start === plan.start && at.end === plan.end) return plan.rsvp;
  const own = plan.rsvp?.[ME];
  return own && own !== "no" ? { [ME]: own } : undefined;
}

/**
 * A plan at another time because that was agreed, or taken back. Somebody with an account answers for themselves, so at another time theirs is taken back by the
 * server (events_moved in 20261227090000_moved_plan_answers.sql) and goes with the next sync, not here.
 */
export function movePlan(before: CalEvent, after: CalEvent): { moved: boolean; undo: () => void } {
  const moved = after.start !== before.start || after.end !== before.end;
  const next = { ...after };
  if (moved && next.rsvp) {
    const accounts = othersWithAccount(spaceById(getState(), next.spaceId));
    const rsvp = { ...Object.fromEntries(Object.entries(next.rsvp).filter(([id]) => accounts.has(id))), ...answersAt(before, after) };
    if (Object.keys(rsvp).length) next.rsvp = rsvp; else delete next.rsvp;
  }
  actions.put("events", next);
  // Everybody is asked again, so whoever couldn't come at the old time counts too.
  if (moved) { noteClash({ ...next, rsvp: answersAt(before, after) }); forgetBack(next.id); }
  return { moved, undo: () => actions.put("events", before) };
}

/**
 * A plan changed by hand. At another time what I said about others goes: my own offers, and to everybody else's this is my
 * word, another time (WCW-260). Or a yes from before would bring the plan back there, on a phone that was off meanwhile.
 */
export function changePlan(before: CalEvent, after: CalEvent): { moved: boolean; undo: () => void } {
  const { mine, theirs } = saidBefore(getState(), before, after, Date.now()), { moved, undo } = movePlan(before, after);
  if (!moved) return { moved, undo };
  for (const a of mine) actions.unask(a.id);
  for (const a of theirs) actions.answerAsk(a.id, "change");
  return { moved, undo: () => {
    undo();
    for (const a of mine) actions.restore("asks", a);
    for (const a of theirs) actions.answerAsk(a.id, a.answers?.[ME] ?? null);
  } };
}
