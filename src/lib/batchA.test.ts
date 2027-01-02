// Roadmap 2026-12-20 Batch A: rota repeats by itself, rescued plans, countdown. Runs in Prague (DST zone).
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { atLocal, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { autofill, cycleOf, daysToFill, parseRota, rotaEntries, ROTA_AHEAD_DAYS, type SavedRota } from "./rota";
import { bestBetFor, busyKey, byShift, clashes, clashKey } from "./rescue";
import { nextTogether, partOf, untilText } from "./countdown";
import type { Stamp } from "./paint";
import type { AvailabilityEntry, CalEvent, Space, State } from "./store";

const night: Stamp = { id: "n", name: "Night", status: "busy", from: "19:00", to: "07:00", hue: "blue" };
const off: Stamp = { id: "o", name: "Off", status: "free", from: "08:00", to: "22:00", hue: "green" };
const me = { spaceId: "s", memberId: "me" };
let n = 0;
const entry = (memberId: string, day: string, from: string, to: string, status: "free" | "busy"): AvailabilityEntry => ({ id: `a${++n}`, spaceId: "s", memberId, status, ...intervalFrom(day, from, to) });
const show = (e: { start: number; end: number; status: string }) => `${isoFromMs(e.start)} ${hhmmFromMs(e.start)}-${hhmmFromMs(e.end)} ${e.status}`;
const space: Space = { id: "s", name: "Us", kind: "couple", createdAt: 0, owner: "me", members: [{ id: "me", name: "Me" }, { id: "p", name: "Sam" }] };
const state = (availability: AvailabilityEntry[], events: CalEvent[] = []): State =>
  ({ v: 1, profile: { name: "Me", onboarded: true, currency: "EUR" }, spaces: [space], events, availability, tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], asks: [], activeSpaceId: null }) as State;

describe("rota that repeats by itself", () => {
  it("reads only well-formed saved rotas", () => {
    expect(parseRota({ kind: "preset", id: "pitman", start: "2026-12-07", filledTo: "2027-01-03" })).toMatchObject({ kind: "preset", offFree: true });
    expect(parseRota({ kind: "preset", id: "nope", start: "2026-12-07", filledTo: "2027-01-03" })).toBeNull();
    expect(parseRota({ kind: "cycle", start: "2026-12-07", days: [[], []], filledTo: "2027-01-03" })).toBeNull();
    expect(parseRota("x")).toBeNull();
  });

  it("fills only days after the ones already handled, up to six weeks ahead", () => {
    const days = daysToFill({ filledTo: "2026-12-31" }, "2026-12-20");
    expect(days[0]).toBe("2027-01-01");
    expect(days[days.length - 1]).toBe("2027-01-30");
    expect(daysToFill({ filledTo: "2026-01-01" }, "2026-12-20")).toHaveLength(ROTA_AHEAD_DAYS);
    expect(daysToFill({ filledTo: "2027-01-30" }, "2026-12-20")).toEqual([]);
  });

  it("a painted cycle paints its stamps on empty days only, through a clock change", () => {
    const rota: SavedRota = { kind: "cycle", start: "2027-03-22", days: [["n"], ["n"], ["o"], []], filledTo: "2027-03-25" };
    const taken = entry("me", "2027-03-27", "10:00", "12:00", "busy");
    const add = rotaEntries([taken], rota, [night, off], [me], ["2027-03-26", "2027-03-27", "2027-03-28", "2027-03-29"]);
    // 26 = cycle day 0 (night), 27 = day 1 but taken, 28 = day 2 (off, the night of the DST change), 29 = day 3 (nothing).
    expect(add.map(show)).toEqual(["2027-03-26 19:00-07:00 busy", "2027-03-28 08:00-22:00 free"]);
  });

  it("a preset fills a month ahead in one go and moves filledTo", () => {
    const rota: SavedRota = { kind: "preset", id: "4on4off-night", start: "2026-12-20", offFree: true, afterFree: false, filledTo: "2026-12-19" };
    const run = autofill([], rota, [], [me], "2026-12-20")!;
    expect(run.rota.filledTo).toBe("2027-01-30");
    expect(run.add).toHaveLength(ROTA_AHEAD_DAYS);
    expect(show(run.add[0])).toBe("2026-12-20 19:00-07:00 busy");
    expect(show(run.add[4])).toBe("2026-12-24 08:00-22:00 free");
    // The next day, only one new day is left to fill.
    expect(autofill([], run.rota, [], [me], "2026-12-21")!.add).toHaveLength(1);
  });

  it("saves the stamps of each day of a painted cycle", () => {
    expect(cycleOf((d) => (d === "2027-01-01" ? [night] : []), "2027-01-01", 3)).toEqual([["n"], [], []]);
  });
});

describe("rescue a plan a shift killed", () => {
  const now = atLocal("2026-12-21", "09:00"); // Monday
  const dinner: CalEvent = { id: "e1", spaceId: "s", title: "Dinner", allDay: false, ...intervalFrom("2026-12-24", "19:00", "21:00") };
  const both = (day: string) => [entry("me", day, "17:00", "23:00", "free"), entry("p", day, "17:00", "23:00", "free")];

  it("flags a plan someone is now on shift for, with the same time on the next free evening", () => {
    const list = [both("2026-12-24")[0], entry("p", "2026-12-24", "19:00", "07:00", "busy"), ...both("2026-12-26")];
    const c = clashes(state(list, [dinner]), now);
    expect(c).toHaveLength(1);
    expect(c[0].busy.map((b) => b.memberId)).toEqual(["p"]);
    expect(byShift(state(list, [dinner]), c[0], [])).toBe(true);
    expect(show({ ...c[0].bestBet!, status: "" })).toBe("2026-12-26 19:00-21:00 ");
  });

  it("leaves plans alone when nobody is busy, or after it was dismissed", () => {
    expect(clashes(state(both("2026-12-24"), [dinner]), now)).toEqual([]);
    const list = [entry("p", "2026-12-24", "19:00", "07:00", "busy")];
    expect(clashes(state(list, [dinner]), now, new Set([clashKey(dinner)]))).toEqual([]);
  });

  it("someone who can't come anyway doesn't make a clash", () => {
    const list = [entry("p", "2026-12-24", "19:00", "07:00", "busy")];
    expect(clashes(state(list, [{ ...dinner, rsvp: { p: "no" } }]), now)).toEqual([]);
  });

  it("suggests the same evening first, then the same time on another day, and never something else (WCW-252)", () => {
    const bet = (list: AvailabilityEntry[], ev = dinner) => { const b = bestBetFor(state(list, [ev]), space, ev, now); return b && show({ ...b, status: "" }).trim(); };
    const shift = (from: string, to: string) => entry("me", "2026-12-24", from, to, "busy");
    const later = both("2026-12-26");
    // A shift until eight: dinner at eight. Free only until six or only from ten: before it, or later that evening.
    expect(bet([...both("2026-12-24"), shift("12:00", "20:00"), ...later])).toBe("2026-12-24 20:00-22:00");
    expect(bet([entry("me", "2026-12-24", "15:00", "18:30", "free"), entry("p", "2026-12-24", "15:00", "18:30", "free"), shift("18:30", "23:00"), ...later])).toBe("2026-12-24 16:30-18:30");
    expect(bet([entry("me", "2026-12-24", "22:30", "02:00", "free"), entry("p", "2026-12-24", "22:30", "02:00", "free"), shift("12:00", "22:30"), ...later])).toBe("2026-12-24 22:30-00:30");
    // The morning of that day is no dinner.
    const morning = [entry("me", "2026-12-24", "08:00", "12:00", "free"), entry("p", "2026-12-24", "08:00", "12:00", "free"), shift("14:00", "23:00")];
    expect(bet([...morning, ...later])).toBe("2026-12-26 19:00-21:00");
    expect(bet(morning)).toBeNull();
    // Another day's own time wins over an earlier day's near one; without it the near one does.
    const near = [entry("me", "2026-12-25", "20:00", "23:00", "free"), entry("p", "2026-12-25", "20:00", "23:00", "free")];
    expect(bet([shift("14:00", "23:00"), ...near, ...later])).toBe("2026-12-26 19:00-21:00");
    expect(bet([shift("14:00", "23:00"), ...near])).toBe("2026-12-25 20:00-22:00");
    // A Tuesday brunch isn't moved to an evening, whichever day it is.
    const brunch: CalEvent = { id: "b", spaceId: "s", title: "Brunch", allDay: false, ...intervalFrom("2026-12-22", "10:00", "12:00") };
    expect(bet([entry("me", "2026-12-22", "08:00", "14:00", "busy"), ...both("2026-12-22"), ...later], brunch)).toBeNull();
  });

  it("suggests a time for somebody who said they can't, too: another time asks everybody again (WCW-252)", () => {
    const ev: CalEvent = { ...dinner, rsvp: { p: "no" } };
    const list = [entry("me", "2026-12-24", "12:00", "20:00", "busy"), entry("me", "2026-12-24", "20:00", "23:00", "free"), entry("p", "2026-12-24", "19:00", "23:00", "busy")];
    // Kim is busy all evening: the next day both are free, and only without such a day the evening for the others.
    expect(bestBetFor(state([...list, ...both("2026-12-26")], [ev]), space, ev, now)?.start).toBe(atLocal("2026-12-26", "19:00"));
  });

  it("busy hours that were known when the plan was saved are no news, more of them are (WCW-252)", () => {
    const known = entry("p", "2026-12-24", "12:00", "20:00", "busy");
    const seen = new Set([busyKey(dinner, { memberId: "p", start: known.start, end: known.end })]);
    const count = (list: AvailabilityEntry[], ev = dinner) => clashes(state(list, [ev]), now, seen).length;
    expect(count([known])).toBe(0);
    expect(count([{ ...known, start: known.start - 3_600_000 }])).toBe(0); // no more of the dinner than before
    expect(count([known, entry("me", "2026-12-24", "18:00", "20:00", "busy")])).toBe(1);
    expect(count([entry("p", "2026-12-24", "12:00", "21:00", "busy")])).toBe(1);
    expect(count([known], { ...dinner, start: dinner.start - 3_600_000, end: dinner.end - 3_600_000 })).toBe(1);
  });

  it("speaks of every space, and of a shift only when it is one (WCW-252)", () => {
    const evening = entry("p", "2026-12-24", "18:00", "00:00", "busy"); // a block nobody ticked in a link
    const s = { ...state([evening], [dinner]), activeSpaceId: "other" };
    const [c] = clashes(s, now);
    expect(c.event.id).toBe("e1");
    expect(byShift(s, c, [night])).toBe(false);
    expect(byShift({ ...s, availability: [{ ...evening, label: "Late" }] }, c, [])).toBe(true);
    expect(byShift({ ...s, availability: [entry("p", "2026-12-24", "19:00", "20:00", "busy")] }, c, [])).toBe(false);
  });

  it("no best bet when nobody is free together for that long", () => {
    expect(bestBetFor(state([entry("me", "2026-12-26", "17:00", "18:00", "free")]), space, dinner, now)).toBeNull();
  });
});

describe("countdown to together", () => {
  it("finds the next evening both are free, after a night shift", () => {
    const now = atLocal("2026-12-21", "09:00");
    const list = [
      // Monday: Sam works nights, so Monday evening is out.
      entry("me", "2026-12-21", "17:00", "23:00", "free"), entry("p", "2026-12-21", "19:00", "07:00", "busy"),
      entry("p", "2026-12-21", "08:00", "17:00", "free"),
      // Thursday both free from 19:00.
      entry("me", "2026-12-24", "19:00", "23:00", "free"), entry("p", "2026-12-24", "18:00", "23:30", "free"),
    ];
    const t = nextTogether(state(list), now)!;
    expect(t.kind).toBe("free");
    expect(`${isoFromMs(t.start)} ${hhmmFromMs(t.start)}`).toBe("2026-12-24 19:00");
    expect(t.part).toBe("evening");
    expect(untilText(t.start, now, "2026-12-21")).toEqual({ unit: "days", n: 3 });
  });

  it("a plan before the next free time wins", () => {
    const now = atLocal("2026-12-21", "09:00");
    const ev: CalEvent = { id: "e", spaceId: "s", title: "Cinema", allDay: false, ...intervalFrom("2026-12-22", "20:00", "22:00") };
    const list = [entry("me", "2026-12-24", "19:00", "23:00", "free"), entry("p", "2026-12-24", "19:00", "23:00", "free")];
    const t = nextTogether(state(list, [ev]), now)!;
    expect(t.kind).toBe("plan");
    expect(untilText(t.start, now, "2026-12-21")).toEqual({ unit: "tomorrow" });
  });

  it("free right now says now; nothing shared says nothing", () => {
    const now = atLocal("2026-12-21", "20:00");
    const list = [entry("me", "2026-12-21", "19:00", "23:00", "free"), entry("p", "2026-12-21", "19:00", "23:00", "free")];
    const t = nextTogether(state(list), now)!;
    expect(t.kind === "free" && t.now).toBe(true);
    expect(untilText(t.start, now, "2026-12-21")).toEqual({ unit: "now" });
    expect(nextTogether(state([]), now)).toBeNull();
  });

  it("words for time of day and distance", () => {
    expect(partOf(atLocal("2026-12-21", "23:30"))).toBe("night");
    expect(partOf(atLocal("2026-12-21", "06:00"))).toBe("morning");
    const now = atLocal("2026-12-21", "09:00");
    expect(untilText(atLocal("2026-12-21", "09:40"), now, "2026-12-21")).toEqual({ unit: "min", n: 40 });
    expect(untilText(atLocal("2026-12-21", "12:00"), now, "2026-12-21")).toEqual({ unit: "h", n: 3 });
    expect(untilText(atLocal("2026-12-21", "19:00"), now, "2026-12-21")).toEqual({ unit: "today" });
  });
});
