// QA-04 (WCW-007): shared windows that cross local midnight must survive Find time.
import { afterEach, describe, expect, it } from "vitest";
import { addDays, atLocal, intervalFrom, isoFromMs } from "./dates";
import { taskBusy, weekPlan } from "./plan";
import type { AvailabilityEntry, Space, State } from "./store";

const H = 3_600_000;
const WEEK = "2027-05-10"; // a Monday, no DST change in this week in any zone used below
const BEFORE = atLocal("2027-05-01", "12:00"); // "now", well before the week

const space: Space = { id: "s1", name: "Home", kind: "couple", members: [{ id: "a", name: "A" }, { id: "b", name: "B" }], createdAt: 0, owner: "a" };

function state(entries: Array<[member: string, day: string, from: string, to: string, status?: "free" | "busy"]>): State {
  const availability: AvailabilityEntry[] = entries.map(([memberId, day, from, to, status = "free"], i) => ({
    id: `e${i}`, spaceId: space.id, memberId, status, ...intervalFrom(day, from, to),
  }));
  return { spaces: [space], availability } as unknown as State;
}

const windows = (s: State, minHours: number, week = WEEK, now = BEFORE) =>
  weekPlan(s, space, week, minHours, undefined, now).flatMap((d) => d.windows.map((w) => ({ day: d.date, ...w })));

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => { process.env.TZ = ORIGINAL_TZ; });

describe.each(["Europe/Prague", "America/New_York", "UTC"])("Find time across midnight (%s)", (tz) => {
  // Vitest reads TZ per Date call, so setting it per suite is enough.
  const run = <T>(fn: () => T) => { process.env.TZ = tz; return fn(); };
  const offsetMin = { "Europe/Prague": -120, "America/New_York": 240, UTC: 0 }[tz];

  it("guards the fixture: the zone really changed", () => run(() => {
    expect(new Date(atLocal("2027-05-12", "12:00")).getTimezoneOffset()).toBe(offsetMin);
  }));

  it("keeps a 22:00–02:00 overlap as one 4 h window on its start day (issue repro, min 3 h)", () => run(() => {
    const s = state([["a", "2027-05-12", "22:00", "02:00"], ["b", "2027-05-12", "22:00", "02:00"]]);
    const ws = windows(s, 3);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({ day: "2027-05-12", kind: "confirmed", start: atLocal("2027-05-12", "22:00"), end: atLocal("2027-05-13", "02:00") });
    expect(ws[0].end - ws[0].start).toBe(4 * H);
    expect(weekPlan(s, space, WEEK, 3, undefined, BEFORE).find((d) => d.date === "2027-05-12")?.confirmed).toBeDefined();
  }));

  it("finds the overlap of two different overnight shifts", () => run(() => {
    const s = state([["a", "2027-05-11", "21:00", "03:00"], ["b", "2027-05-11", "23:00", "05:00"]]);
    const ws = windows(s, 3);
    // Confirmed where both are free; the wider 21:00–05:00 stretch is "possible" (one side unknown).
    expect(ws.map((w) => [w.day, w.kind, isoFromMs(w.end), w.end - w.start])).toEqual([
      ["2027-05-11", "confirmed", "2027-05-12", 4 * H],
      ["2027-05-11", "possible", "2027-05-12", 8 * H],
    ]);
  }));

  it("a window starting on the week's last night is not cut at the end of the week", () => run(() => {
    const sunday = addDays(WEEK, 6);
    const s = state([["a", sunday, "22:00", "02:00"], ["b", sunday, "22:00", "02:00"]]);
    const ws = windows(s, 3);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({ day: sunday, end: atLocal(addDays(sunday, 1), "02:00") });
    // ...and it is not listed again the following week.
    expect(windows(s, 1, addDays(WEEK, 7))).toEqual([]);
  }));

  it("a busy entry after midnight still splits the window", () => run(() => {
    const s = state([["a", "2027-05-12", "22:00", "02:00"], ["b", "2027-05-12", "22:00", "02:00"], ["b", "2027-05-13", "00:30", "01:00", "busy"]]);
    expect(windows(s, 3)).toEqual([]);
    expect(windows(s, 2).map((w) => w.end - w.start)).toEqual([2.5 * H]);
  }));

  it("an overnight window already under way is offered from now, on today", () => run(() => {
    const s = state([["a", "2027-05-12", "22:00", "02:00"], ["b", "2027-05-12", "22:00", "02:00"]]);
    const now = atLocal("2027-05-12", "23:00");
    const ws = windows(s, 1, WEEK, now);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({ day: "2027-05-12", start: now, end: atLocal("2027-05-13", "02:00") });
  }));

  it("a window under way keeps one start across renders a few minutes apart (the tick stays)", () => run(() => {
    const s = state([["a", "2027-05-12", "07:00", "22:00"], ["b", "2027-05-12", "07:00", "22:00"]]);
    const a = windows(s, 1, WEEK, atLocal("2027-05-12", "08:31"));
    const b = windows(s, 1, WEEK, atLocal("2027-05-12", "08:38") + 17_000);
    expect(a[0].start).toBe(atLocal("2027-05-12", "08:45"));
    expect(b[0].start).toBe(a[0].start);
  }));

  it("same-day windows are unchanged", () => run(() => {
    const s = state([["a", "2027-05-14", "09:00", "17:00"], ["b", "2027-05-14", "12:00", "20:00"]]);
    const plan = weekPlan(s, space, WEEK, 3, undefined, BEFORE);
    expect(plan).toHaveLength(7);
    expect(plan.map((d) => d.windows.filter((w) => w.kind === "confirmed").length)).toEqual([0, 0, 0, 0, 1, 0, 0]);
    expect(plan[4].confirmed).toMatchObject({ start: atLocal("2027-05-14", "12:00"), end: atLocal("2027-05-14", "17:00") });
  }));
});

// QA-04 × QA-05: an overnight shift on the night the clocks change keeps its real length in Find time.
// Prague 2027: forward 28 March, back 31 October. New York 2027: forward 14 March, back 7 November.
describe.each([
  ["Europe/Prague", "2027-03-27", "2027-03-22", 5],
  ["Europe/Prague", "2027-10-30", "2027-10-25", 7],
  ["America/New_York", "2027-03-13", "2027-03-08", 5],
  ["America/New_York", "2027-11-06", "2027-11-01", 7],
])("Find time on a clock-change night (%s, %s)", (tz, night, week, realHours) => {
  const run = <T>(fn: () => T) => { process.env.TZ = tz; return fn(); };
  const now = atLocal("2027-01-04", "12:00");

  it(`keeps a shared 22:00–04:00 shift as one ${realHours} h window on its start day`, () => run(() => {
    const s = state([["a", night, "22:00", "04:00"], ["b", night, "22:00", "04:00"]]);
    const ws = windows(s, 1, week, now);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({ day: night, kind: "confirmed", start: atLocal(night, "22:00"), end: atLocal(addDays(night, 1), "04:00") });
    expect(ws[0].end - ws[0].start).toBe(realHours * H);
  }));

  it("a 1 h busy entry inside the change hour still splits the window, not the whole day", () => run(() => {
    const s = state([["a", night, "22:00", "04:00"], ["b", night, "22:00", "04:00"], ["b", addDays(night, 1), "00:00", "01:00", "busy"]]);
    const ws = windows(s, 1, week, now);
    expect(ws.map((w) => [w.day, (w.end - w.start) / H])).toEqual([[night, 2], [addDays(night, 1), realHours - 3]]);
  }));
});

// WCW-058: a timed to-do makes the person on it busy in Find time, without its title.
describe("timed to-dos in Find time", () => {
  it("blocks the assignee for its length, and nobody else", () => {
    const s = {
      ...state([["a", "2027-05-12", "09:00", "18:00"], ["b", "2027-05-12", "09:00", "18:00"]]),
      tasks: [
        { id: "t1", spaceId: space.id, title: "Vet", due: "2027-05-12", time: "12:00", mins: 90, assignee: "b", done: false, createdAt: 0 },
        { id: "t2", spaceId: space.id, title: "No one", due: "2027-05-12", time: "10:00", done: false, createdAt: 0 },
        { id: "t3", spaceId: space.id, title: "Done", due: "2027-05-12", time: "15:00", assignee: "a", done: true, createdAt: 0 },
      ],
    } as unknown as State;
    const ws = windows(s, 1).filter((w) => w.kind === "confirmed");
    expect(ws.map((w) => [w.start, w.end])).toEqual([
      [atLocal("2027-05-12", "13:30"), atLocal("2027-05-12", "18:00")],
      [atLocal("2027-05-12", "09:00"), atLocal("2027-05-12", "12:00")],
    ]);
    expect(taskBusy(s, space.id, "a")).toEqual([]);
    expect(taskBusy(s, space.id, "b")[0]).not.toHaveProperty("title");
  });
});
