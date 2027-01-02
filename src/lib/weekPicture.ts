/**
 * What is on the picture of a week (WCW-262): when everybody is free, the plans, and how many shifts lie between. Anybody may
 * see it, so it holds nothing that is one person's: no names, no hours that say whose they are, no plan's title unless the one
 * who shares it picks it. And it is worked out only from what everybody in the space can see, so a gap in it never gives away
 * a plan of mine somewhere else, and two phones make the same picture, but for one case: hours that are all somebody else's are
 * left out, mine are not. Unknown is never free (PRODUCT-CONTRACT).
 */
import { DAY_MS, addDays, atLocal, hhmmFromMs, isoFromMs, weekDays } from "./dates";
import type { KeptLog } from "./domain/kept";
import { FORMER_MEMBER } from "./domain/people";
import { isNightShift, NIGHT_MAX_MS, QUIET_FROM, QUIET_TO } from "./domain/recovery";
import { isRotaShift } from "./domain/rotation";
import { LONG_BUSY_MS, STARTER_STAMPS, stampFor } from "./paint";
import { localHour, nextQuarter, sharedWindows, taskBusy } from "./plan";
import { ME, type AvailabilityEntry, type CalEvent, type Space, type State } from "./store";
import { isFromLink } from "./together";

/** A stretch in one day's column, which runs from 6:00 to 6:00: 0 is its top, 1 its foot. */
export interface Stretch { col: number; from: number; to: number }
export type ShiftWord = "early" | "day" | "late" | "night" | "long";
const WORDS: ShiftWord[] = ["early", "day", "late", "night", "long"];

export interface WeekPicture {
  /** Its seven days, "YYYY-MM-DD". */
  days: string[];
  /** Where everybody is free for an hour or more, and has nothing planned. */
  free: Stretch[];
  /** Where somebody is busy. One tone: it never says that nobody is home. */
  busy: Stretch[];
  /** The days worth naming, 0 to 6. */
  freeDays: number[];
  /** So many of its days are over. */
  over: number;
  /** The days a shift of each kind begins on, over everybody. Not how many shifts: two on one night would say that nobody is home. */
  shifts: { kind: ShiftWord; count: number }[];
  /** Our plans, in order: the first and the last day each takes, and whether it has ended. */
  plans: { id: string; title: string; col: number; last: number; isOver: boolean }[];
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

/** Hours somebody has on so many days, in this week or the four on either side of it, are the ones they work. Two can be a weekend away. */
const OFTEN = 3, AROUND = 28;
/** Nobody but a rota with a day and a night in one works longer. */
const LONGEST_MS = 13 * HOUR;

/**
 * The shifts somebody has that begin in these days. Free and busy don't say what a time is, and a wrong word would go out to
 * everybody, so a time is called a shift only by hours that can hardly be anything else: a common rota's, or the same on three
 * days. An ordinary working day, sleep after a night, a day away and the hours left unticked in a link stay plain busy. One that
 * is over before the paper begins isn't drawn, so it has no word either.
 */
function shiftsOf(entries: AvailabilityEntry[], days: string[], begins: number): { kind: ShiftWord; day: string }[] {
  const long = entries.filter((a) => a.status === "busy" && a.end - a.start >= LONG_BUSY_MS), theirs = long.filter((a) => days.includes(isoFromMs(a.start)));
  const isNight = (a: AvailabilityEntry) => isNightShift(a, localHour), length = (a: AvailabilityEntry) => a.end - a.start;
  const hours = (a: AvailabilityEntry) => `${hhmmFromMs(a.start)}-${hhmmFromMs(a.end)}`;
  const isKnown = (a: AvailabilityEntry) => isRotaShift(hhmmFromMs(a.start), hhmmFromMs(a.end)) || !!stampFor(a, STARTER_STAMPS);
  const isOften = (a: AvailabilityEntry) => new Set(long.filter((b) => hours(b) === hours(a)).map((b) => isoFromMs(b.start))).size >= OFTEN;
  const isSleep = (a: AvailabilityEntry) => long.some((b) => isNight(b) && a.start >= b.end && a.start - b.end < 3 * HOUR);
  const isUnticked = (a: AvailabilityEntry) => isFromLink(a) && entries.some((b) => b !== a && isFromLink(b) && (b.end === a.start || b.start === a.end));
  const isWorkday = (a: AvailabilityEntry) => isoFromMs(a.start) === isoFromMs(a.end) && hhmmFromMs(a.start) >= "07:30" && hhmmFromMs(a.end) <= "18:00";
  // Asleep every night of the week: nobody works seven of them, unless they are longer than a night's sleep.
  const slept = new Set(theirs.filter((a) => isNight(a) && length(a) <= 9 * HOUR).map((a) => isoFromMs(a.start))).size === days.length;
  return theirs.flatMap((a): { kind: ShiftWord; day: string }[] => {
    if (a.end <= begins || isWorkday(a) || (!isKnown(a) && (length(a) > LONGEST_MS || isSleep(a) || isUnticked(a) || !isOften(a)))) return [];
    const from = localHour(a.start);
    if (isNight(a)) return slept && length(a) <= 9 * HOUR ? [] : [{ kind: "night", day: isoFromMs(a.start) }];
    return [{ kind: length(a) > NIGHT_MAX_MS ? "long" : from < 7 ? "early" : from < 12 ? "day" : "late", day: isoFromMs(a.start) }];
  });
}

const people = (sp: Space) => sp.members.filter((m) => m.name !== FORMER_MEMBER);

/** The spaces in view that have a week to make a picture of: those with somebody in them besides me. */
export const pictureSpaces = (s: Pick<State, "spaces" | "activeSpaceId">): Space[] =>
  s.spaces.filter((sp) => sp.kind !== "personal" && people(sp).length > 1 && (!s.activeSpaceId || sp.id === s.activeSpaceId));

/** Something of it is still to come, so it is worth showing. */
export const isAhead = (p: WeekPicture): boolean => p.freeDays.length > 0 || p.plans.some((x) => !x.isOver);

export function weekPictureOf(s: State, sp: Space, weekStart: string, log: KeptLog, now: number): WeekPicture {
  const days = weekDays(weekStart), next = addDays(weekStart, 7);
  const from = atLocal(days[0], "06:00"), to = atLocal(next, "06:00");
  const members = people(sp), ids = members.map((m) => m.id);
  const space = { ...sp, members };
  const said = s.availability.filter((a) => a.spaceId === sp.id && ids.includes(a.memberId) && a.start < to && a.end > from);

  const isOff = (e: CalEvent) => log[e.id]?.a === "moved" || log[e.id]?.a === "missed";
  const saysNo = (e: CalEvent) => ids.filter((id) => e.rsvp?.[id] === "no").length;
  // A plan of the space, whoever looks: at least two of us come.
  // It stands on the day it begins, also before that day's paper does: a taxi at 3:30 on Monday is Monday's.
  const ours = s.events.filter((e) => e.spaceId === sp.id && (e.end > from || isoFromMs(e.start) >= days[0]) && isoFromMs(e.start) < next && ids.length - saysNo(e) >= 2 && !isOff(e));
  const plans = [...ours].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)).map((e) => {
    const col = Math.max(0, days.indexOf(isoFromMs(e.start)));
    return { id: e.id, title: e.title, col, last: Math.max(col, days.filter((day) => atLocal(day, "06:00") < e.end).length - 1), isOver: e.end <= now };
  });

  // What everybody in the space can see. Our own plans take their time like everywhere else: booked is booked, and whoever
  // gets the picture would read a planned evening as one to come round on.
  const takesTime = s.events.filter((e) => !isOff(e));
  const known: State = { ...s, tasks: s.tasks.filter((t) => !t.private), events: takesTime.filter((e) => e.spaceId === sp.id) };
  const shared = (x: State) => (members.length < 2 ? [] : sharedWindows(x, space, { from, to, minMs: HOUR }));
  // A day's free time is what begins before its midnight: Saturday from 0:00 isn't Friday's.
  const windows = shared(known).flatMap((w) => days.flatMap((day) => {
    const midnight = atLocal(addDays(day, 1), "00:00"), start = Math.max(w.start, atLocal(day, "06:00"));
    return start < midnight && Math.min(w.end, midnight) - start >= HOUR ? [{ start, end: Math.min(w.end, atLocal(addDays(day, 1), "06:00")) }] : [];
  }));
  const free = columns(days, windows);

  const isRunning = now >= atLocal(days[0], "00:00");
  const over = isRunning ? days.filter((day) => atLocal(addDays(day, 1), "06:00") <= now).length : 0;
  // The days worth naming have time left for something: still ahead, and awake.
  const awake = days.map((day) => {
    const a = Math.max(atLocal(day, `0${QUIET_TO}:00`), nextQuarter(now)), b = atLocal(day, `${QUIET_FROM}:00`);
    return Math.max(0, ...windows.map((w) => Math.min(w.end, b) - Math.max(w.start, a)));
  });
  const withHours = (h: number) => awake.flatMap((ms, col) => (ms >= h * HOUR ? [col] : []));
  const freeDays = withHours(2).length ? withHours(2) : withHours(1);

  // Hours that are all one person's say whose they are. My own I may send around, somebody else's I may not. Saying when I'm free makes them no less theirs.
  const marked = said.filter((a) => a.status === "busy" && !isLinkNight(a)), tasks = ids.map((id) => ({ id, times: taskBusy(known, sp.id, id) }));
  const owners = ids.filter((id) => marked.some((a) => a.memberId === id) || tasks.some((t) => t.id === id && t.times.some((x) => x.start < to && x.end > from)));
  const isTheirs = owners.length === 1 && owners[0] !== ME;
  const busy = isTheirs ? [] : columns(days, [...marked, ...tasks.flatMap((t) => t.times)]);
  const near = isTheirs ? [] : s.availability.filter((a) => a.spaceId === sp.id && a.start > from - AROUND * DAY_MS && a.start < to + AROUND * DAY_MS);
  const all = ids.flatMap((id) => shiftsOf(near.filter((a) => a.memberId === id), days, from));
  const shifts = WORDS.map((kind) => ({ kind, count: new Set(all.flatMap((x) => (x.kind === kind ? [x.day] : []))).size })).filter((x) => x.count);

  const total = (ws: { start: number; end: number }[]) => ws.reduce((n, w) => n + w.end - w.start, 0);
  return {
    days, free, busy, freeDays, over, shifts, plans,
    isEmpty: !free.length && !busy.length && !plans.length,
    hasMineUnder: total(shared({ ...s, events: takesTime })) < total(shared(known)),
    silent: ids.filter((id) => !said.some((a) => a.memberId === id)),
  };
}
