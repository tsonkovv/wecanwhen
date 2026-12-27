import { atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { isShift, type Stamp } from "./paint";
import { busyDuring, daysIn, nextQuarter, sharedWindows, type Busy } from "./plan";
import type { CalEvent, Space, State } from "./store";

/**
 * Rescue a plan a rota change killed (roadmap 2026-12-20, A2). When busy hours
 * land on a plan's time (yours or a partner's, after sync), Today says so and
 * offers the new best bet: a time like the plan's own that everyone is free for.
 * Nothing changes until someone taps Move.
 */
export interface Clash {
  event: CalEvent;
  space: Space;
  /** Whose busy hours the plan lies in now, and which. */
  busy: Busy[];
  /** the new time, same length as the plan; null when nothing like it fits in the next two weeks */
  bestBet: { start: number; end: number } | null;
}

export const RESCUE_DAYS = 14;
/** A time this far from the plan's own is still the same idea; dinner is never offered at nine in the morning (WCW-252). */
const NEAR = 3 * 3_600_000;
const EVENING = "17:00";

/**
 * A time like the plan's own when everyone is free for its length (WCW-252): the same day, up to three hours earlier
 * or later, and for an evening plan any later time that evening. Then the same clock time on another day, then one
 * near it. Nothing alike says nothing: "Sat 18:00" for a Tuesday brunch was only the first free hours there were.
 * Another time asks everybody again, so a time for all of them comes first; without one, those who didn't say they can't.
 */
export function bestBetFor(s: State, space: Space, ev: CalEvent, now: number): { start: number; end: number } | null {
  const all = space.members.map((m) => m.id), coming = all.filter((id) => ev.rsvp?.[id] !== "no");
  return betFor(s, space, ev, now, all) ?? (coming.length < all.length ? betFor(s, space, ev, now, coming) : null);
}

function betFor(s: State, space: Space, ev: CalEvent, now: number, going: string[]): { start: number; end: number } | null {
  if (going.length < 2) return null;
  const len = ev.end - ev.start;
  const from = nextQuarter(now), day = isoFromMs(ev.start), clock = hhmmFromMs(ev.start);
  // The plan itself is in the calendar at its old time: it doesn't stand in its own way (WCW-247).
  const windows = sharedWindows(s, space, { from, to: from + RESCUE_DAYS * 86_400_000, minMs: len, members: going, exceptId: ev.id });
  // In each window, on each of its days: the start nearest to the plan's own.
  const starts = windows.flatMap((w) => {
    const out: { at: number; off: number; same: boolean }[] = [];
    for (const d of daysIn(w)) {
      const own = atLocal(d, clock), at = Math.min(Math.max(own, w.start), w.end - len);
      const isLater = d === day && clock >= EVENING && at > own && isoFromMs(at) === day;
      if (at !== ev.start && (Math.abs(at - own) <= NEAR || isLater)) out.push({ at, off: Math.abs(at - own), same: d === day });
    }
    return out;
  });
  const rank = (x: { off: number; same: boolean }) => (x.same ? 0 : x.off === 0 ? 1 : 2);
  // The same day: the nearest, and of two as near the later one. Other days: the first.
  const [best] = starts.sort((a, b) => rank(a) - rank(b) || (a.same ? a.off - b.off || b.at - a.at : a.at - b.at));
  return best ? { start: best.at, end: best.at + len } : null;
}

/**
 * Timed plans in the next two weeks, in every shared space, that lie in somebody's busy hours. `seen`: what this
 * person knows already, because the busy hours were there when the plan was saved, or they chose to keep it (clashSeen.ts).
 */
export function clashes(s: State, now: number, seen: ReadonlySet<string> = new Set()): Clash[] {
  const until = now + RESCUE_DAYS * 86_400_000;
  const out: Clash[] = [];
  for (const ev of s.events) {
    if (ev.allDay || ev.start <= now || ev.start > until || seen.has(clashKey(ev))) continue;
    const space = s.spaces.find((x) => x.id === ev.spaceId);
    if (!space || space.kind === "personal" || space.members.length < 2) continue;
    const busy = busyDuring(s, space.id, ev.start, ev.end, ev.rsvp);
    if (busy.every((b) => seen.has(busyKey(ev, b)))) continue;
    out.push({ event: ev, space, busy, bestBet: bestBetFor(s, space, ev, now) });
  }
  return out.sort((a, b) => a.event.start - b.event.start);
}

/** Is it a shift that landed on the plan? Then the card may say so. */
export const byShift = (s: State, c: Clash, stamps: Stamp[]) =>
  s.availability.some((a) => a.spaceId === c.space.id && a.start < c.event.end && a.end > c.event.start && c.busy.some((b) => b.memberId === a.memberId) && isShift(a, stamps));

/** A plan at one time. Kept for what was put aside before WCW-252: then everything about it was. */
export const clashKey = (ev: Pick<CalEvent, "id" | "start">) => `${ev.id}@${ev.start}`;

/** The part of a plan somebody can't make: moving the plan, or busy hours that take more of it, ask again. */
export const busyKey = (ev: Pick<CalEvent, "id" | "start" | "end">, b: Busy) => `${clashKey(ev)}/${b.memberId}/${Math.max(b.start, ev.start)}-${Math.min(b.end, ev.end)}`;
