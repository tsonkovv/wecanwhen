"use client";
/** The one way a plan is saved (WCW-252), for New plan, Change plan, Find time and "Move it". */
import { noteClash } from "./clashSeen";
import { othersWithAccount } from "./cloud/mapping";
import { actions, getState, ME, spaceById, type CalEvent } from "./store";

/** A new plan. Busy hours it lies in were named before it was saved (`BookedNote`), so they aren't news afterwards. */
export function addPlan(e: Omit<CalEvent, "id">): string {
  const id = actions.addEvent(e);
  noteClash({ ...e, id });
  return id;
}

/**
 * A changed plan. At another time only the answer of the person who moved it stands: the others said yes to the old one.
 * Somebody with an account answers for themselves, so theirs is taken back by the server (events_moved in
 * 20261227090000_moved_plan_answers.sql) and goes with the next sync, not here.
 */
export function changePlan(before: CalEvent, after: CalEvent): { moved: boolean; undo: () => void } {
  const moved = after.start !== before.start || after.end !== before.end;
  const next = { ...after };
  if (moved && next.rsvp) {
    const own = othersWithAccount(spaceById(getState(), next.spaceId)).add(ME);
    const rsvp = Object.fromEntries(Object.entries(next.rsvp).filter(([id]) => own.has(id)));
    if (Object.keys(rsvp).length) next.rsvp = rsvp; else delete next.rsvp;
  }
  actions.put("events", next);
  if (moved) noteClash(next);
  return { moved, undo: () => actions.put("events", before) };
}
