/**
 * The week in a guide's picture (WCW-240): two people, what they do when, and the hours both
 * are free. The green hours are worked out here, never typed in, so a picture can't claim an
 * evening the two rotas don't have. Hours are numbers from midnight: 18.25 = 18:15.
 */
export type Busy = "work" | "night" | "asleep";
export interface Bar { kind: Busy; from: number; to: number }
export interface Day {
  /** What each person does that day. Hours left out are free. */
  a: Bar[];
  b: Bar[];
  /** One of them has just worked nights or a 12-hour day: time together, but not for plans. */
  slow?: boolean;
}
export interface Span { from: number; to: number }

/** Shared time is looked for from 9:00 to 23:00; before and after that people sleep. */
export const AWAKE: Span = { from: 9, to: 23 };
/** Less than this is a hello at the door, not time together. */
const SHORTEST = 0.5;

const covers = (bars: Bar[], at: number) => bars.some((x) => at >= x.from && at < x.to);

function spansWhere(test: (at: number) => boolean, within: Span): Span[] {
  const out: Span[] = [];
  // Quarter hours: every time in the guides is on one.
  for (let at = within.from; at < within.to; at += 0.25) {
    if (!test(at)) continue;
    const last = out[out.length - 1];
    if (last && last.to === at) last.to = at + 0.25;
    else out.push({ from: at, to: at + 0.25 });
  }
  return out;
}

/** When both are free on a day. */
export const sharedOn = (d: Day, within: Span = AWAKE): Span[] =>
  spansWhere((at) => !covers(d.a, at) && !covers(d.b, at), within).filter((s) => s.to - s.from >= SHORTEST);

/** When both are at work: with children at home, somebody else has to be there. */
export const nobodyHomeOn = (d: Day): Span[] =>
  spansWhere((at) => covers(d.a.filter((x) => x.kind !== "asleep"), at) && covers(d.b.filter((x) => x.kind !== "asleep"), at), { from: 0, to: 24 });

/** "17:30" */
export const clock = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

const NIGHT = (first: boolean, last: boolean): Bar[] => [
  ...(first ? [] : ([{ kind: "night", from: 0, to: 7.5 }, { kind: "asleep", from: 7.5, to: 13.5 }] as Bar[])),
  ...(last ? [] : ([{ kind: "night", from: 18.25, to: 24 }] as Bar[])),
];
/** 9:00 to 17:00 with half an hour each way. */
const OFFICE: Bar[] = [{ kind: "work", from: 8.5, to: 17.5 }];
/** 7:00 to 19:00 with half an hour each way. */
const TWELVE: Bar[] = [{ kind: "work", from: 6.5, to: 19.5 }];
/** 14:00 to 22:00 and 6:00 to 14:00, half an hour each way. */
const LATE: Bar[] = [{ kind: "work", from: 13.5, to: 22.5 }];
/** Up before five, so asleep before the late shift comes home. */
const EARLY: Bar[] = [{ kind: "work", from: 5.5, to: 14.5 }, { kind: "asleep", from: 21.5, to: 24 }];
const FREE: Day = { a: [], b: [] };

/** Guide 1: three nights, then off; the other in an office. */
export const NIGHTS_WEEK: Day[] = [
  { a: NIGHT(true, false), b: OFFICE },
  { a: NIGHT(false, false), b: OFFICE },
  { a: NIGHT(false, false), b: OFFICE },
  { a: NIGHT(false, true), b: OFFICE, slow: true },
  { a: [], b: OFFICE },
  FREE,
  FREE,
];

/** Guide 2: 2-2-3 (rotation.ts "pitman", DDOODDDOODDOOO from a Monday), the other in an office. */
const pitman = (cycle: string): Day[] =>
  [...cycle].map((c, i) => ({ a: c === "D" ? TWELVE : [], b: i < 5 ? OFFICE : [], ...(c === "D" ? { slow: true } : {}) }));
export const LONG_WEEK: Day[] = pitman("DDOODDD");
export const SHORT_WEEK: Day[] = pitman("OODDOOO");

/** Guide 3: four 12-hour days, then off; the other in an office. */
export const FOUR_DAYS_WEEK: Day[] = [
  ...Array.from({ length: 4 }, (): Day => ({ a: TWELVE, b: OFFICE, slow: true })),
  { a: [], b: OFFICE },
  FREE,
  FREE,
];

/** Guide 4: one on lates, one on earlies, Monday to Friday. */
export const OPPOSITE_WEEK: Day[] = [...Array.from({ length: 5 }, (): Day => ({ a: LATE, b: EARLY, slow: true })), FREE, FREE];
