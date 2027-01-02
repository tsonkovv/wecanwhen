import { addDays, atLocal } from "./dates";
import { freeOf, nextQuarter, sharedWindows } from "./plan";
import { hasPro, PRO_PREVIEW } from "./pro";
import { inScope, ME, type Space, type State } from "./store";

/**
 * Day timeline (WCW-062): one day of a space laid out on a time-of-day track, one row
 * per person, so a group sees where their shifts and busy time leave a gap: a free
 * hour for coffee, an hour and a half for the gym. The track runs 06:00 to 06:00 the
 * next morning so night shifts show whole. Positions are real instants, so a clock
 * change day is simply 23 or 25 hours long. Unknown is never free (PRODUCT-CONTRACT).
 */

export type SegState = "free" | "busy" | "unknown";
/** `label` is what the stretch is ("Gym", "Night"), present only where it was painted in a Pro space (WCW-D82). */
export interface Seg { start: number; end: number; state: SegState; label?: string }
export interface Row { memberId: string; segs: Seg[] }
export interface Gap { start: number; end: number }

/** Where the track starts and ends for a day. */
export function trackBounds(day: string, from = "06:00") {
  return { start: atLocal(day, from), end: atLocal(addDays(day, 1), from) };
}

/** One person's day as free / busy / unknown stretches; busy wins where entries overlap. */
export function rowFor(s: State, space: Space, memberId: string, start: number, end: number): Seg[] {
  return segsOf(s.availability.filter((a) => a.spaceId === space.id && a.memberId === memberId), start, end);
}

/** Free / busy / unknown stretches from a list of entries, cut to [start, end). */
export function segsOf(entries: { start: number; end: number; status: string; label?: string }[], start: number, end: number): Seg[] {
  const mine = entries.filter((a) => a.end > start && a.start < end);
  const cuts = new Set([start, end]);
  for (const a of mine) {
    if (a.start > start) cuts.add(a.start);
    if (a.end < end) cuts.add(a.end);
  }
  const pts = [...cuts].sort((x, y) => x - y);
  const out: Seg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const over = mine.filter((e) => e.start < b && e.end > a);
    const state: SegState = over.some((e) => e.status === "busy") ? "busy" : over.some((e) => e.status === "free") ? "free" : "unknown";
    const label = over.filter((e) => e.status === state && e.label).sort((x, y) => x.start - y.start)[0]?.label;
    const last = out[out.length - 1];
    if (last && last.state === state && last.label === label && last.end === a) last.end = b;
    else out.push({ start: a, end: b, state, ...(label ? { label } : {}) });
  }
  return out;
}

/**
 * Stretches where every person can give at least `minMs`, on the track of `day`: the same times the free list has.
 * Past time is left out: a gap that already started begins with the next quarter hour, as there.
 */
export function gapsTogether(s: State, space: Space, day: string, minMs: number, now = Date.now()): Gap[] {
  const { start, end } = trackBounds(day);
  const rangeStart = Math.max(start, nextQuarter(now));
  if (space.members.length < 2 || rangeStart >= end) return [];
  return sharedWindows(s, space, { from: rangeStart, to: end, minMs }).map(({ start: a, end: b }) => ({ start: a, end: b }));
}

/** Why a gap works (WCW-252): each person's own free stretch around it that day, you first. */
export function whyFree(s: State, space: Space, day: string, gap: Gap): (Gap & { memberId: string })[] {
  const { start, end } = trackBounds(day);
  return [...space.members].sort((a, b) => Number(b.id === ME) - Number(a.id === ME)).flatMap((m) => {
    const own = freeOf(s, space, m.id, start, end).find((w) => w.start <= gap.start && w.end >= gap.end);
    return own ? [{ memberId: m.id, start: own.start, end: own.end }] : [];
  });
}

export function dayTimeline(s: State, space: Space, day: string): { start: number; end: number; rows: Row[] } {
  const { start, end } = trackBounds(day);
  return { start, end, rows: space.members.map((m) => ({ memberId: m.id, segs: rowFor(s, space, m.id, start, end) })) };
}

/**
 * Pro gate for the timeline (WCW-D70): true = only
 * spaces with Pro see it. Reads the existing per-space Pro status (src/lib/proSpaces.ts);
 * the single Pro check for every feature is brain task T-039 and will replace this read.
 * NEXT_PUBLIC_PRO_PREVIEW=1 at build time opens it for previews and tests.
 */
export const TIMELINE_NEEDS_PRO = true;

export function timelineUnlocked(spaceId: string, isPro: (id: string) => boolean = hasPro, preview = PRO_PREVIEW): boolean {
  return !TIMELINE_NEEDS_PRO || preview || isPro(spaceId);
}

/** A timed plan on the Today by hour strip; `lane` stacks plans that overlap. */
export interface HourPlan { id: string; title: string; start: number; end: number; lane: number }

/**
 * Today by hour (WCW-066): today's timed plans on one lane, then one row per person of
 * the shared space Today is about (the space on show, else the one with the next plan
 * today, else the oldest shared space). You come first. With no shared space it is
 * just your plans and your own marked times, across every space.
 */
export function todayHours(s: State, day: string, now = Date.now()) {
  const { start, end } = trackBounds(day);
  const events = inScope(s, s.events).filter((e) => !e.allDay && e.end > start && e.start < end).sort((a, b) => a.start - b.start || b.end - a.end);
  const laneEnds: number[] = [];
  const plans: HourPlan[] = events.map((e) => {
    let lane = laneEnds.findIndex((t) => t <= e.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = e.end;
    return { id: e.id, title: e.title, start: e.start, end: e.end, lane };
  });
  const allDay = inScope(s, s.events).filter((e) => e.allDay && e.end > start && e.start < end).map((e) => e.title);
  const shared = s.spaces.filter((x) => x.kind !== "personal").sort((a, b) => a.createdAt - b.createdAt);
  const active = shared.find((x) => x.id === s.activeSpaceId);
  const soonest = events.find((e) => e.end > now && shared.some((x) => x.id === e.spaceId));
  const space = active ?? shared.find((x) => x.id === soonest?.spaceId) ?? shared[0] ?? null;
  const rows: Row[] = space
    ? [...space.members].sort((a, b) => Number(b.id === ME) - Number(a.id === ME)).map((m) => ({ memberId: m.id, segs: rowFor(s, space, m.id, start, end) }))
    : [{ memberId: ME, segs: segsOf(s.availability.filter((a) => a.memberId === ME), start, end) }];
  return { start, end, plans, lanes: Math.max(1, laneEnds.length), allDay, space, rows };
}
