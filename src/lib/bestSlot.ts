/**
 * The best time together for a typed plan (WCW-259): "pizza Fri" says a day, "kino" only what it is. By the one rule for
 * shared time (`sharedWindows`), so the card offers what Find time offers, and says in one word how sure that is.
 */
import { addDays, atLocal, dayBounds, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { stillAhead, usualSlot } from "./domain/quickEntry";
import { busyDuring, daysIn, nextQuarter, participantsFor, plansDuring, recoveryOf, sharedWindows, slotIn } from "./plan";
import { ME, type Space, type State } from "./store";

/**
 * confirmed: everybody has said they are free. possible: nobody is busy, and somebody hasn't said. unmarked: nobody has
 * said anything about those hours. busy: somebody is, or a plan is there. solo: nobody to agree with.
 */
export type SlotKind = "confirmed" | "possible" | "unmarked" | "busy" | "solo";
export interface Slot { start: number; end: number; kind: SlotKind; /** Who hasn't said. */ missing: string[]; /** Whose busy hours, or sleep after a night shift. */ busy: string[]; /** Plans already there. */ over: string[] }
export interface Wish {
  date: string;
  /** Days from `date` it may be; one without it. */
  within?: number;
  /** Hours that were typed: they stay as they are. */
  from?: string;
  to?: string;
  /** Hours such a thing usually has: moved into the time they share. */
  usual?: { from: string; to: string };
}
type Hours = { start: number; end: number };

const HOUR = 3_600_000;
/** As far from the usual hour it is still the same idea (rescue.ts). */
const NEAR = 3 * HOUR;
const LOOK_DAYS = 14;

/** What everybody has said about these hours. */
export function slotState(s: State, space: Space, w: Hours): Slot {
  const none = { ...w, missing: [] as string[], busy: [] as string[], over: [] as string[] };
  if (space.kind === "personal" || space.members.length < 2) return { ...none, kind: "solo" };
  const asleep = recoveryOf(participantsFor(s, space)).filter((r) => r.start < w.end && r.end > w.start).map((r) => r.who);
  const busy = [...new Set([...busyDuring(s, space.id, w.start, w.end).map((b) => b.memberId), ...asleep])];
  const over = plansDuring(s, space.id, w.start, w.end).map((e) => e.title);
  if (busy.length || over.length) return { ...none, kind: "busy", busy, over };
  const [found] = sharedWindows(s, space, { from: w.start, to: w.end, minMs: w.end - w.start, possible: true });
  return found ? { ...none, kind: found.kind, missing: found.unknownParticipants } : { ...none, kind: "unmarked", missing: space.members.map((m) => m.id) };
}

/** Times everybody shares in these days, each day once, the nearest to the hours that were wished for on it. */
function inDays(s: State, space: Space, w: { from: number; to: number; len: number; clock?: string; now: number; exceptId?: string; possible?: boolean }): Hours[] {
  const from = Math.max(w.from, nextQuarter(w.now));
  if (from >= w.to) return [];
  const byDay = new Map<string, Hours & { off: number }>();
  // The last evening may run past midnight.
  for (const x of sharedWindows(s, space, { from, to: w.to + 6 * HOUR, minMs: Math.min(w.len, HOUR), exceptId: w.exceptId, possible: w.possible })) {
    for (const day of daysIn(x)) {
      const { rangeStart, rangeEnd } = dayBounds(day);
      const part = { start: Math.max(x.start, rangeStart), end: Math.min(x.end, rangeEnd + 6 * HOUR) };
      if (part.start >= Math.min(rangeEnd, w.to)) continue;
      let at: Hours | undefined, off = 0;
      if (w.clock) {
        const own = atLocal(day, w.clock), start = Math.max(part.start, Math.min(own, part.end - w.len));
        off = Math.abs(start - own);
        if (start + w.len <= part.end && off <= NEAR) at = { start, end: start + w.len };
      } else {
        const slot = slotIn(s, space.id, part);
        if (slot.end - slot.start >= HOUR) at = slot;
      }
      const had = byDay.get(day);
      if (at && isoFromMs(at.start) === day && (!had || (w.clock ? off < had.off : false))) byDay.set(day, { ...at, off });
    }
  }
  return [...byDay.values()].sort((a, b) => a.start - b.start).map(({ start, end }) => ({ start, end }));
}

/** Where a typed plan goes: `slot`, and when not everybody is free then, the nearest time they all are. */
export function bestSlot(s: State, space: Space, wish: Wish, now: number): { slot: Slot; other?: Slot } {
  const state = (w: Hours) => slotState(s, space, w);
  const isSolo = space.kind === "personal" || space.members.length < 2;
  const usual = wish.usual ?? undefined;
  const typed = wish.from ? intervalFrom(wish.date, wish.from, wish.to ?? twoHoursOn(wish.from)) : undefined;
  const len = typed ? typed.end - typed.start : usual ? hoursOf(wish.date, usual) : 2 * HOUR;
  const clock = wish.from ?? usual?.from;
  const range = { from: dayBounds(wish.date).rangeStart, to: dayBounds(addDays(wish.date, Math.max(1, wish.within ?? 1) - 1)).rangeEnd };
  const look = (possible: boolean) => (isSolo ? [] : inDays(s, space, { ...range, len, clock, now, possible }));

  let slot: Slot | undefined = typed && state(typed);
  if (!slot) {
    const [shared] = look(false);
    const [maybe] = shared ? [] : look(true);
    slot = shared || maybe ? state(shared ?? maybe) : undefined;
  }
  if (!slot) {
    const recent = s.events.filter((e) => e.spaceId === space.id && !e.allDay).sort((a, b) => b.start - a.start).map((e) => ({ from: hhmmFromMs(e.start), to: hhmmFromMs(e.end) }));
    const hours = stillAhead(usual ?? usualSlot(recent), wish.date === isoFromMs(now), hhmmFromMs(now));
    slot = state(intervalFrom(wish.date, hours.from, hours.to));
  }
  if (slot.kind === "confirmed" || slot.kind === "solo") return { slot };
  const { start } = slot;
  const day = isoFromMs(start);
  // The same day first, then the days that were asked for, then the next two weeks.
  const nearest = (xs: Hours[]) => [...xs].sort((a, b) => Number(isoFromMs(b.start) === day) - Number(isoFromMs(a.start) === day) || a.start - b.start)[0];
  const later = isSolo ? [] : inDays(s, space, { from: Math.min(range.from, start), to: range.from + LOOK_DAYS * 24 * HOUR, len, clock: clock ?? hhmmFromMs(start), now });
  const other = nearest(later);
  return { slot, ...(other && other.start !== start ? { other: state(other) } : {}) };
}

/** Times everybody shares in the next two weeks, near the hours of `near`, one a day: what another time is chosen from. */
export function freeSlots(s: State, space: Space, { near, now, exceptId, max = 3 }: { near: Hours; now: number; exceptId?: string; max?: number }): Hours[] {
  if (space.kind === "personal" || space.members.length < 2) return [];
  const from = nextQuarter(now);
  return inDays(s, space, { from, to: from + LOOK_DAYS * 24 * HOUR, len: near.end - near.start, clock: hhmmFromMs(near.start), now, exceptId })
    .filter((x) => x.start !== near.start)
    .slice(0, max);
}

const twoHoursOn = (from: string) => hhmmFromMs(atLocal("2026-01-15", from) + 2 * HOUR);
const hoursOf = (date: string, h: { from: string; to: string }) => { const w = intervalFrom(date, h.from, h.to); return w.end - w.start; };

/** What I have said about the hours of a plan somebody asks me about (`exceptId`: the plan itself). Nothing when I haven't. */
export function mineThen(s: State, space: Space, w: Hours, exceptId?: string): { is: "free" | "busy" } | { is: "plan"; title: string } | undefined {
  if (busyDuring(s, space.id, w.start, w.end).some((b) => b.memberId === ME)) return { is: "busy" };
  const [plan] = plansDuring(s, space.id, w.start, w.end, exceptId);
  if (plan) return { is: "plan", title: plan.title };
  return sharedWindows(s, space, { from: w.start, to: w.end, minMs: w.end - w.start, members: [ME], exceptId }).length ? { is: "free" } : undefined;
}
