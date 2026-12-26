import { findCandidateWindows } from "./domain/availability";
import { addDays, atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { participantsFor, restedWindows, taskBusy } from "./plan";
import type { CalEvent, Space, State } from "./store";

/**
 * Rescue a plan a rota change killed (roadmap 2026-12-20, A2). When someone's shift
 * moves onto a plan's time (theirs or a partner's, after sync), Today says so and
 * offers the new best bet: the soonest time everyone is free for as long as the plan,
 * at the same time of day when that fits. Nothing changes until someone taps Move.
 */
export interface Clash {
  event: CalEvent;
  space: Space;
  /** member ids now busy during the plan */
  busy: string[];
  /** the new time, same length as the plan; null when nothing fits in the next two weeks */
  bestBet: { start: number; end: number } | null;
}

export const RESCUE_DAYS = 14;

/** Members marked busy for any part of [start, end) in that space (a "can't" RSVP doesn't count: they aren't going). */
function busyDuring(s: State, space: Space, ev: CalEvent): string[] {
  return space.members
    .filter((m) => ev.rsvp?.[m.id] !== "no")
    .filter((m) =>
      [...s.availability.filter((a) => a.spaceId === space.id && a.memberId === m.id), ...taskBusy(s, space.id, m.id)]
        .some((a) => a.status === "busy" && a.start < ev.end && a.end > ev.start),
    )
    .map((m) => m.id);
}

/** The soonest time everyone is free for the plan's length, preferring the plan's own clock time. */
export function bestBetFor(s: State, space: Space, ev: CalEvent, now: number): { start: number; end: number } | null {
  const len = ev.end - ev.start;
  const going = space.members.filter((m) => ev.rsvp?.[m.id] !== "no").map((m) => m.id);
  if (going.length < 2) return null;
  const rangeStart = Math.ceil(now / 900_000) * 900_000;
  const rangeEnd = rangeStart + RESCUE_DAYS * 86_400_000;
  // The plan itself is in the calendar at its old time: it doesn't stand in its own way (WCW-247).
  const ps = participantsFor(s, space, going, ev.id);
  // Never into someone's sleep after a night shift (roadmap B1).
  const windows = restedWindows(ps, findCandidateWindows(ps, { rangeStart, rangeEnd, minDurationMs: len, includePossible: false }), len)
    .filter((w) => !(w.start < ev.end && w.end > ev.start))
    .sort((a, b) => a.start - b.start);
  const clock = hhmmFromMs(ev.start);
  let sameTime: number | null = null;
  for (const w of windows) {
    for (let d = isoFromMs(w.start); d <= isoFromMs(w.end); d = addDays(d, 1)) {
      const at = atLocal(d, clock);
      if (at >= w.start && at + len <= w.end && (sameTime === null || at < sameTime)) sameTime = at;
    }
  }
  const start = sameTime ?? windows[0]?.start;
  return start === undefined ? null : { start, end: start + len };
}

/** Shared timed plans in the next two weeks that someone is now busy for. */
export function clashes(s: State, now: number, dismissed: ReadonlySet<string> = new Set()): Clash[] {
  const until = now + RESCUE_DAYS * 86_400_000;
  const out: Clash[] = [];
  for (const ev of s.events) {
    if (ev.allDay || ev.start <= now || ev.start > until || dismissed.has(clashKey(ev))) continue;
    const space = s.spaces.find((x) => x.id === ev.spaceId);
    if (!space || space.kind === "personal" || space.members.length < 2) continue;
    if (s.activeSpaceId && space.id !== s.activeSpaceId) continue;
    const busy = busyDuring(s, space, ev);
    if (!busy.length) continue;
    out.push({ event: ev, space, busy, bestBet: bestBetFor(s, space, ev, now) });
  }
  return out.sort((a, b) => a.event.start - b.event.start);
}

/** A plan at one time: moving it or a new clash at the new time asks again. */
export const clashKey = (ev: Pick<CalEvent, "id" | "start">) => `${ev.id}@${ev.start}`;
