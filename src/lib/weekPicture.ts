/**
 * What is on the picture of a week (WCW-262): when everybody is free, the plans, and how many shifts lie between. Anybody may
 * see it, so it holds nothing that is one person's: no names, no hours that say whose they are, no plan's title unless the one
 * who shares it picks it. And it is worked out only from what everybody in the space can see, so a gap in it never gives away
 * a plan of mine somewhere else, and two phones make the same picture. Unknown is never free (PRODUCT-CONTRACT).
 */
import { addDays, atLocal, hhmmFromMs, isoFromMs, weekDays } from "./dates";
import type { KeptLog } from "./domain/kept";
import { FORMER_MEMBER } from "./domain/people";
import { isNightShift, NIGHT_MAX_MS, QUIET_FROM, QUIET_TO } from "./domain/recovery";
import { isRotaShift } from "./domain/rotation";
import { LONG_BUSY_MS, STARTER_STAMPS, stampFor } from "./paint";
import { localHour, nextQuarter, sharedWindows, taskBusy } from "./plan";
import { ME, type AvailabilityEntry, type CalEvent, type Space, type State } from "./store";

/** A stretch in one day's column, which runs from 6:00 to 6:00: 0 is its top, 1 its foot. */
export interface Stretch { col: number; from: number; to: number }
export type ShiftWord = "early" | "day" | "late" | "night" | "long";
const WORDS: ShiftWord[] = ["early", "day", "late", "night", "long"];

export interface WeekPicture {
  /** Its seven days, "YYYY-MM-DD". */
  days: string[];
  /** Where everybody is free for an hour or more. */
  free: Stretch[];
  /** Where somebody is busy. One tone: it never says that nobody is home. */
  busy: Stretch[];
  /** The days worth naming, 0 to 6. */
  freeDays: number[];
  /** So many of its days are over; 0 for a week that hasn't begun, and for one that is over as a whole. */
  over: number;
  /** Shifts that begin in it, over everybody. */
  shifts: { kind: ShiftWord; count: number }[];
  /** Our plans, by the day they begin on. */
  plans: { id: string; title: string; col: number }[];
  isEmpty: boolean;
  /** For the sheet, never on the picture: something of mine lies in the free time that nobody else knows of. */
  hasMineUnder: boolean;
  /** For the sheet too: who hasn't said anything about this week. */
  silent: string[];
}

const HOUR = 3_600_000;
/** Is the time from 6:00 to 6:00 of one day on, by the clock on the wall: a night of 23:00 to 6:00 is as long on every day. */
const place = (days: string[], col: number, ms: number) => {
  const iso = isoFromMs(ms), d = new Date(ms), isNext = iso > days[col];
  return Math.min(1, Math.max(0, (d.getHours() * 60 + d.getMinutes() + (isNext ? 1440 : 0) - 360) / 1440));
};

/** Cut into the columns it lies in, one after the other. */
function columns(days: string[], ivs: { start: number; end: number }[]): Stretch[] {
  return days.flatMap((day, col) => {
    const top = atLocal(day, "06:00"), foot = atLocal(addDays(day, 1), "06:00");
    const out: Stretch[] = [];
    for (const iv of ivs.filter((x) => x.start < foot && x.end > top).sort((a, b) => a.start - b.start)) {
      const from = iv.start <= top ? 0 : place(days, col, iv.start), to = iv.end >= foot ? 1 : place(days, col, iv.end);
      const last = out[out.length - 1];
      if (last && from <= last.to) last.to = Math.max(last.to, to);
      else if (to > from) out.push({ col, from, to });
    }
    return out;
  });
}

/** An unticked night of a week kept from a Free Together link. Hardly anybody ticks three in the morning. */
const isLinkNight = (a: AvailabilityEntry) => !a.label && ["00:00-03:00", "03:00-06:00"].includes(`${hhmmFromMs(a.start)}-${hhmmFromMs(a.end)}`);

/**
 * The shifts somebody has that begin in these days, once a kind a day. Free and busy don't say what a time is, so it is called
 * a shift only by its hours, as everybody's phone sees them: a night, a common rota, or the same hours on two days.
 */
function shiftsOf(entries: AvailabilityEntry[], days: string[], isWorker: boolean): { kind: ShiftWord; day: string }[] {
  const long = entries.filter((a) => a.status === "busy" && a.end - a.start >= LONG_BUSY_MS && days.includes(isoFromMs(a.start)));
  const hours = (a: AvailabilityEntry) => `${hhmmFromMs(a.start)}-${hhmmFromMs(a.end)}`;
  const isUsual = (a: AvailabilityEntry) => isWorker && long.some((b) => hours(b) === hours(a) && isoFromMs(b.start) !== isoFromMs(a.start));
  const out = new Map<string, { kind: ShiftWord; day: string }>();
  for (const a of long) {
    const isRota = isRotaShift(hhmmFromMs(a.start), hhmmFromMs(a.end)), day = isoFromMs(a.start), from = localHour(a.start);
    const kind: ShiftWord | null = a.end - a.start > NIGHT_MAX_MS ? (isRota ? "long" : null)
      : isNightShift(a, localHour) ? "night"
      : !isRota && !stampFor(a, STARTER_STAMPS) && !isUsual(a) ? null
      : from < 7 ? "early" : from < 12 ? "day" : "late";
    if (kind) out.set(`${kind}${day}`, { kind, day });
  }
  return [...out.values()];
}

const people = (sp: Space) => sp.members.filter((m) => m.name !== FORMER_MEMBER);

/** The spaces in view that have a week to make a picture of: those with somebody in them besides me. */
export const pictureSpaces = (s: Pick<State, "spaces" | "activeSpaceId">): Space[] =>
  s.spaces.filter((sp) => sp.kind !== "personal" && people(sp).length > 1 && (!s.activeSpaceId || sp.id === s.activeSpaceId));

/** Something of it is still to come, so it is worth showing. A week that hasn't begun counts whole. */
export const isAhead = (p: WeekPicture): boolean => p.freeDays.length > 0 || p.plans.some((x) => x.col >= p.over);

export function weekPictureOf(s: State, sp: Space, weekStart: string, log: KeptLog, now: number): WeekPicture {
  const days = weekDays(weekStart), next = addDays(weekStart, 7);
  const from = atLocal(days[0], "06:00"), to = atLocal(next, "06:00");
  const members = people(sp), ids = members.map((m) => m.id);
  const space = { ...sp, members };
  const said = s.availability.filter((a) => a.spaceId === sp.id && ids.includes(a.memberId) && a.start < to && a.end > from);

  const isOff = (e: CalEvent) => log[e.id]?.a === "moved" || log[e.id]?.a === "missed";
  const ours = s.events.filter((e) => e.spaceId === sp.id && e.end > from && isoFromMs(e.start) < next && e.rsvp?.[ME] !== "no" && ids.some((id) => id !== ME && e.rsvp?.[id] !== "no") && !isOff(e));
  const plans = ours
    .map((e) => ({ id: e.id, title: e.title, start: e.start, col: Math.max(0, days.indexOf(isoFromMs(e.start))) }))
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
    .map(({ id, title, col }) => ({ id, title, col }));

  // What everybody in the space can see. A plan of ours is time together, so it doesn't cut it.
  const known: State = { ...s, tasks: s.tasks.filter((t) => !t.private), events: s.events.filter((e) => e.spaceId === sp.id && !ours.includes(e) && !isOff(e)) };
  const shared = (x: State) => (members.length < 2 ? [] : sharedWindows(x, space, { from, to, minMs: HOUR }));
  // A day's free time is what begins before its midnight: Saturday from 0:00 isn't Friday's.
  const windows = shared(known).flatMap((w) => days.flatMap((day) => {
    const midnight = atLocal(addDays(day, 1), "00:00"), start = Math.max(w.start, atLocal(day, "06:00"));
    return start < midnight && Math.min(w.end, midnight) - start >= HOUR ? [{ start, end: Math.min(w.end, atLocal(addDays(day, 1), "06:00")) }] : [];
  }));
  const free = columns(days, windows);

  const isRunning = now >= atLocal(days[0], "00:00") && now < to;
  const over = isRunning ? Math.max(0, days.filter((day) => atLocal(addDays(day, 1), "06:00") <= now).length) : 0;
  const awake = days.map((day) => {
    const a = Math.max(atLocal(day, `0${QUIET_TO}:00`), isRunning ? nextQuarter(now) : 0), b = atLocal(day, `${QUIET_FROM}:00`);
    return Math.max(0, ...windows.map((w) => Math.min(w.end, b) - Math.max(w.start, a)));
  });
  const withHours = (h: number) => awake.flatMap((ms, col) => (ms >= h * HOUR ? [col] : []));
  const freeDays = withHours(2).length ? withHours(2) : withHours(1);

  const busy = columns(days, [...said.filter((a) => a.status === "busy" && !isLinkNight(a)), ...ids.flatMap((id) => taskBusy(known, sp.id, id))]);
  const all = members.flatMap((m) => shiftsOf(said.filter((a) => a.memberId === m.id), days, m.id === ME || !!m.account));
  const shifts = WORDS.map((kind) => ({ kind, count: all.filter((x) => x.kind === kind).length })).filter((x) => x.count);

  const total = (ws: { start: number; end: number }[]) => ws.reduce((n, w) => n + w.end - w.start, 0);
  return {
    days, free, busy, freeDays, over, shifts, plans,
    isEmpty: !free.length && !busy.length && !plans.length,
    hasMineUnder: total(shared({ ...s, events: s.events.filter((e) => !ours.includes(e) && !isOff(e)) })) < total(shared(known)),
    silent: ids.filter((id) => !said.some((a) => a.memberId === id)),
  };
}
