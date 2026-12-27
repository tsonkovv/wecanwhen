import { findCandidateWindows, type CandidateWindow, type ParticipantAvailability } from "./domain/availability";
import { recoveryAfter } from "./domain/recovery";
import { addDays, atLocal, dayBounds, hhmmFromMs, intervalFrom, isoFromMs, todayISO, weekDays } from "./dates";
import { usualSlot } from "./domain/quickEntry";
import { clean, DEFAULT_MINS } from "./domain/taskDetails";
import { ME, type CalEvent, type Space, type State, type Task } from "./store";

/** When a timed to-do happens (WCW-058): its day and start time, for its length (default 1 h). */
export function taskWhen(t: Task): { start: number; end: number } | null {
  const d = clean(t as unknown as Record<string, unknown> & { due?: string });
  if (!t.due || !d.time) return null;
  const start = atLocal(t.due, d.time);
  return { start, end: start + (d.mins ?? DEFAULT_MINS) * 60_000 };
}

/**
 * Open timed to-dos in this space make the person on them busy, without a
 * title (only busy is shared, PRODUCT-CONTRACT). Unassigned ones block nobody.
 */
export function taskBusy(s: State, spaceId: string, memberId: string) {
  return (s.tasks ?? [])
    .filter((t) => t.spaceId === spaceId && !t.done && t.assignee === memberId)
    .map(taskWhen)
    .filter((w): w is { start: number; end: number } => !!w)
    .map((w) => ({ ...w, status: "busy" as const }));
}

/** List order for to-dos: by day, then time (a timed one before an all-day one), undated last. */
export const byWhen = (a: Task, b: Task) =>
  (a.due ?? "9").localeCompare(b.due ?? "9") || (clean(a as never).time ?? "99").localeCompare(clean(b as never).time ?? "99");

/**
 * Time a plan already takes (WCW-247): booked is booked, so it is never offered again.
 * A timed plan takes the time of everyone in its space who hasn't said they can't. On my own
 * phone my plans elsewhere count too: personal ones, and those I said I'm going to. Nobody
 * else's phone knows about those, and nothing about them is shared. An all-day plan (a
 * birthday, a trip together) takes no hours.
 */
export function planBusy(s: State, spaceId: string, memberId: string, exceptId?: string) {
  const personal = new Set(s.spaces.filter((x) => x.kind === "personal").map((x) => x.id));
  const takes = (e: CalEvent) =>
    e.spaceId === spaceId ? e.rsvp?.[memberId] !== "no" : memberId === ME && (personal.has(e.spaceId) || e.rsvp?.[ME] === "going");
  return (s.events ?? [])
    .filter((e) => !e.allDay && e.id !== exceptId && e.end > e.start && takes(e))
    .map(({ start, end }) => ({ start, end, status: "busy" as const, plan: true as const }));
}

/**
 * Plans a new one from `start` to `end` in this space would lie over (WCW-247), first to last:
 * those in the space that somebody still comes to, and mine in every other space unless I said
 * I can't. `exceptId` is the plan being changed.
 */
export function plansDuring(s: State, spaceId: string, start: number, end: number, exceptId?: string): CalEvent[] {
  const members = s.spaces.find((x) => x.id === spaceId)?.members ?? [];
  const on = (e: CalEvent) => (e.spaceId === spaceId ? members.some((m) => e.rsvp?.[m.id] !== "no") : e.rsvp?.[ME] !== "no");
  return s.events
    .filter((e) => !e.allDay && e.id !== exceptId && e.start < end && e.end > start && on(e))
    .sort((a, b) => a.start - b.start);
}

/** A stretch somebody is busy for, as they gave it. */
export interface Busy { memberId: string; start: number; end: number }

/**
 * Whose busy hours a plan from `start` to `end` would lie in (WCW-252): what people said and their to-dos with a time,
 * you first. Whoever said they can't come (`rsvp`) is left out. A plan at that time is `plansDuring`'s to name.
 */
export function busyDuring(s: State, spaceId: string, start: number, end: number, rsvp?: CalEvent["rsvp"]): Busy[] {
  const members = s.spaces.find((x) => x.id === spaceId)?.members ?? [];
  return [...members].sort((a, b) => Number(b.id === ME) - Number(a.id === ME)).filter((m) => rsvp?.[m.id] !== "no").flatMap((m) => {
    const out: Busy[] = [];
    const said = s.availability.filter((a) => a.spaceId === spaceId && a.memberId === m.id && a.status === "busy");
    for (const a of [...said, ...taskBusy(s, spaceId, m.id)].filter((x) => x.start < end && x.end > start).sort((x, y) => x.start - y.start)) {
      const last = out[out.length - 1];
      if (last && a.start < last.end) last.end = Math.max(last.end, a.end); // said twice, or a to-do during a shift
      else out.push({ memberId: m.id, start: a.start, end: a.end });
    }
    return out;
  });
}

/** What everyone in the list said, to-dos with a time and plans already made included. `exceptId`: a plan that is being moved. */
export function participantsFor(s: State, space: Space, memberIds?: string[], exceptId?: string): ParticipantAvailability[] {
  const ids = memberIds ?? space.members.map((m) => m.id);
  return ids.map((id) => ({
    participantId: id,
    intervals: [
      ...s.availability
        .filter((a) => a.spaceId === space.id && a.memberId === id)
        .map(({ start, end, status }) => ({ start, end, status })),
      ...taskBusy(s, space.id, id),
      ...planBusy(s, space.id, id, exceptId),
    ],
  }));
}

export interface DayPlan {
  date: string;
  windows: CandidateWindow[];
  confirmed?: CandidateWindow;
}

/** "Now" for a time that is running: rounded up to the next quarter hour, so it reads as 8:45, not 8:38. */
export const nextQuarter = (now: number) => Math.ceil(now / 900_000) * 900_000;

/** Local hour of an instant, with minutes as a fraction (device clock). */
export const localHour = (ms: number) => { const d = new Date(ms); return d.getHours() + d.getMinutes() / 60; };

/**
 * Sleep after a night shift (roadmap B1), for everyone in the list: never offered as a time
 * together. Each stretch says whose sleep it is.
 */
export function recoveryOf(ps: ParticipantAvailability[]): { start: number; end: number; who: string }[] {
  return ps.flatMap((p) => recoveryAfter(p.intervals, localHour).map((r) => ({ ...r, who: p.participantId })));
}

/**
 * The hours each person can really give: what they said, with the sleep after a night shift as taken. It is taken
 * before windows are looked for, not cut out of them: cut later, a time still waiting for somebody's answer could
 * shrink to the very one everybody has (WCW-252).
 */
export const withSleep = (ps: ParticipantAvailability[]): ParticipantAvailability[] =>
  ps.map((p) => ({ ...p, intervals: [...p.intervals, ...recoveryAfter(p.intervals, localHour).map((r) => ({ ...r, status: "busy" as const, plan: true as const }))] }));

export interface Looking {
  from: number;
  to: number;
  minMs: number;
  /** Only these people; everyone in the space without it. */
  members?: string[];
  /** A plan that is being moved doesn't stand in its own way. */
  exceptId?: string;
  /** Times that still wait for somebody's answer too. */
  possible?: boolean;
}

/**
 * The one rule for a time together (WCW-252): everybody said they are free, and nobody is busy, in a plan, on a to-do
 * with a time or asleep after a night shift. Every screen that offers a time asks here, so they all offer the same.
 * First to last.
 */
export function sharedWindows(s: State, space: Space, { from, to, minMs, members, exceptId, possible = false }: Looking): CandidateWindow[] {
  return findCandidateWindows(withSleep(participantsFor(s, space, members, exceptId)), { rangeStart: from, rangeEnd: to, minDurationMs: minMs, includePossible: possible })
    .sort((a, b) => a.start - b.start);
}

/** What one person can give between two moments, by the same rule: free, and nothing else in it. */
export const freeOf = (s: State, space: Space, memberId: string, from: number, to: number, minMs = 1): CandidateWindow[] =>
  sharedWindows(s, space, { from, to, minMs, members: [memberId] });

const TWO_HOURS = 2 * 3_600_000;

/** The local days a stretch touches. A list of its own: written as a loop inside another one, the built page lost the import of `addDays`. */
export function daysIn(w: { start: number; end: number }): string[] {
  const out: string[] = [];
  for (let day = isoFromMs(w.start); day <= isoFromMs(w.end); day = addDays(day, 1)) out.push(day);
  return out;
}

/**
 * The hours to offer inside a longer free time (WCW-252): when this space usually meets, else 18:00 to 20:00, else
 * its first two hours. A day free from 8:00 was offered for dinner at 8:00, and a poll asked about nine hours.
 * Only on the day it begins, the one every card names: "Free together now, until Sun 22:00" opened New plan for
 * Sunday evening, because Saturday's 18:00 had passed.
 * `atLeast`: the length somebody looked for. `exactly`: the length of what they chose (a coffee, a trip).
 */
export function slotIn(s: State, spaceId: string, w: { start: number; end: number }, { atLeast = 0, exactly }: { atLeast?: number; exactly?: number } = {}): { start: number; end: number } {
  const usual = usualSlot(s.events.filter((e) => e.spaceId === spaceId && !e.allDay).sort((a, b) => b.start - a.start).map((e) => ({ from: hhmmFromMs(e.start), to: hhmmFromMs(e.end) })));
  for (const slot of [usual, usualSlot([])]) {
    const iv = intervalFrom(isoFromMs(w.start), slot.from, slot.to);
    if (iv.start < w.start || iv.end > w.end) continue;
    // Longer than the slot: it runs on, and where the free time ends first it begins earlier.
    const len = exactly ?? Math.max(iv.end - iv.start, atLeast), end = Math.min(w.end, iv.start + len);
    return { start: Math.max(w.start, end - len), end };
  }
  return { start: w.start, end: Math.min(w.end, w.start + (exactly ?? Math.max(TWO_HOURS, atLeast))) };
}

type Hours = { start: number; end: number };
/**
 * What a poll asks about for each ticked time: the hours `slotOf` offers in it. A free evening and the wider time around
 * it that waits for an answer hold the same two hours: the wider one was ticked for what the evening doesn't have, so it
 * asks about hours from there (`partOf`), by day. With less than `atLeast` left it says the same, and is asked about once.
 */
export function slotsToAsk<T extends Hours>(ticked: T[], atLeast: number, slotOf: (w: T) => Hours, partOf: (w: Hours) => Hours): Hours[] {
  const asked = new Map<T, Hours>();
  for (const w of [...ticked].sort((a, b) => a.end - a.start - (b.end - b.start))) {
    const rest: Hours[] = [];
    let at = w.start;
    for (const x of [...asked.keys()].filter((x) => x.start < w.end && x.end > w.start).sort((a, b) => a.start - b.start)) {
      rest.push({ start: at, end: x.start });
      at = Math.max(at, x.end);
    }
    rest.push({ start: at, end: w.end });
    // Nobody meant two in the morning: what is left of a day runs from eight to midnight.
    const byDay = rest.map((x) => {
      const day = isoFromMs(x.start);
      return { start: Math.max(x.start, atLocal(day, "08:00")), end: Math.min(x.end, atLocal(addDays(day, 1), "00:00")) };
    }).filter((x) => x.end - x.start >= atLeast);
    const o = [slotOf(w), ...byDay.map(partOf)].find((x) => ![...asked.values()].some((y) => y.start === x.start && y.end === x.end));
    if (o) asked.set(w, o);
  }
  return ticked.flatMap((w) => asked.get(w) ?? []);
}

/** What every "Plan" on a free time opens New plan with. */
export function planIn(s: State, spaceId: string, w: { start: number; end: number }) {
  const at = slotIn(s, spaceId, w);
  return { date: isoFromMs(at.start), spaceId, from: hhmmFromMs(at.start), to: hhmmFromMs(at.end), fromOverlap: true };
}

/**
 * Free together for days on end: one time for each day, from 6:00 to 6:00, so the night stays with its evening
 * (WCW-253). As one long line it stood under its first day only, and the days after it looked taken. One of up to a
 * day stays whole, also from an evening through the morning after it, to noon. Parts shorter than `minMs` are left out.
 */
function byDay<T extends CandidateWindow>(w: T, minMs: number): T[] {
  const iso = isoFromMs(w.start), isNight = w.start < atLocal(iso, "06:00");
  const next = isNight ? iso : addDays(iso, 1), cut = atLocal(next, "06:00");
  if (w.end <= cut || (w.end - w.start <= 24 * 3_600_000 && (isNight || w.end <= atLocal(next, "12:00")))) return [w];
  return [{ ...w, end: cut }, ...byDay({ ...w, start: cut }, minMs)].filter((x) => x.end - x.start >= minMs);
}

/**
 * Windows for each day of a week. The intersection runs once over the whole
 * week (plus the night after its last day), so a shared window that crosses
 * midnight, like an overnight shift, stays one window instead of being cut
 * in two at 00:00; one of several days is cut in the morning (byDay). Each window is listed under the local day it starts on,
 * so one that began the night before the week belongs to the previous week.
 */
export function weekPlan(s: State, space: Space, weekStart: string, minHours: number, memberIds?: string[], now = Date.now()): DayPlan[] {
  const days = weekDays(weekStart);
  const weekStart0 = dayBounds(days[0]).rangeStart;
  const weekEnd = dayBounds(days[days.length - 1]).rangeEnd;
  // One day either side: the last night's windows may run past the week, and a
  // window already running at the week's first midnight is seen whole (then dropped below).
  const rangeEnd = dayBounds(isoFromMs(weekEnd)).rangeEnd;
  const lookBack = dayBounds(addDays(days[0], -1)).rangeStart;
  // Never suggest the past. "Now" is rounded up, so a window that starts now keeps
  // the same start from one render to the next.
  const from = Math.min(nextQuarter(now), weekEnd);
  const minMs = minHours * 3_600_000;
  const look = { members: memberIds, possible: true };
  const all = (memberIds ?? space.members).length < 2 && space.kind !== "personal"
    ? []
    : sharedWindows(s, space, { ...look, from: lookBack, to: rangeEnd, minMs })
        // Cut first, then without what is over: a day keeps its hours, and its tick, while time goes by.
        .flatMap((w) => byDay(w, minMs))
        .map((w) => ({ ...w, start: Math.max(w.start, from) }))
        .filter((w) => w.end - w.start >= minMs && w.start < weekEnd && w.start >= weekStart0)
        // Who hasn't said anything yet is another question for each day; where everybody has, it is a confirmed one already.
        .flatMap((w) => (w.kind === "confirmed" ? [w] : sharedWindows(s, space, { ...look, from: w.start, to: w.end, minMs: w.end - w.start }).filter((x) => x.kind === "possible")));
  return days.map((date) => {
    const windows = all.filter((w) => isoFromMs(w.start) === date);
    return { date, windows, confirmed: windows.find((w) => w.kind === "confirmed") };
  });
}

/**
 * Whether `w` is still the time that was ticked for a poll (WCW-251). One that is running starts a quarter later
 * with every quarter hour that passes. A plan, a to-do or busy hours put in it make it another time, also once
 * they are over: then the time that was ticked isn't free as a whole any more. One that has grown, because a day
 * goes on to noon now, still holds the hours that were ticked (WCW-253).
 */
export function stillTicked(s: State, space: Space, minHours: number, ticked: CandidateWindow, w: CandidateWindow): boolean {
  if (ticked.kind !== w.kind || w.start < ticked.start) return false;
  if (w.start === ticked.start) return w.end >= ticked.end;
  return w.end === ticked.end && weekPlan(s, space, isoFromMs(ticked.start), minHours, undefined, ticked.start - (ticked.start % 900_000))
    .some((d) => d.windows.some((x) => x.kind === ticked.kind && x.start === ticked.start && x.end === ticked.end));
}

/** For a week with nothing left that everybody shares: is that because plans are in it (WCW-251)? */
export const takenByPlans = (s: State, space: Space, weekStart: string, minHours: number, now = Date.now()) =>
  weekPlan({ ...s, events: [] }, space, weekStart, minHours, undefined, now).some((d) => d.confirmed);

/** Next confirmed shared window across shared spaces in scope, within 14 days. */
export function nextSharedTime(s: State): { space: Space; window: CandidateWindow } | null {
  const shared = s.spaces.filter((x) => x.kind !== "personal" && x.members.length >= 2 && (!s.activeSpaceId || x.id === s.activeSpaceId));
  let best: { space: Space; window: CandidateWindow } | null = null;
  const t = todayISO();
  for (const space of shared) {
    for (const wk of [0, 7]) {
      const days = weekPlan(s, space, addDays(t, wk), 1);
      for (const d of days) {
        if (d.confirmed && (!best || d.confirmed.start < best.window.start)) best = { space, window: d.confirmed };
      }
    }
  }
  return best;
}

/** Coarse per-member summary for a day, for the week grid. */
export function memberDay(s: State, spaceId: string, memberId: string, date: string): "free" | "busy" | "mixed" | "unknown" {
  const { rangeStart, rangeEnd } = dayBounds(date);
  const ivs = [...s.availability.filter((a) => a.spaceId === spaceId && a.memberId === memberId), ...taskBusy(s, spaceId, memberId)]
    .filter((a) => a.end > rangeStart && a.start < rangeEnd);
  const free = ivs.some((i) => i.status === "free");
  const busy = ivs.some((i) => i.status === "busy");
  return free && busy ? "mixed" : free ? "free" : busy ? "busy" : "unknown";
}
