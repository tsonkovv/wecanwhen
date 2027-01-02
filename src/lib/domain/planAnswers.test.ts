import { describe, expect, it } from "vitest";
import type { Activity, PlanAction } from "./activity";
import { gentleDays, planToAsk, streakState, type KeptLog } from "./kept";
import { answerFor, keptLogWith, planWas, waitingDays } from "./planAnswers";

const DAY = 86_400_000, FRI = Date.parse("2027-01-15T19:00:00Z");
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const plan = (over: Partial<{ id: string; start: number; end: number; rsvp: Record<string, string> }> = {}) => ({ id: "p", spaceId: "s", title: "Dinner", start: FRI, end: FRI + 7_200_000, ...over });
let n = 0;
const said = (action: PlanAction, at: number, over: Partial<Activity> = {}): Activity => ({ id: `l${String(n++).padStart(4, "0")}`, spaceId: "s", list: "plans", itemId: "p", title: "Plan", action, was: new Date(FRI).toISOString(), by: "me", at, ...over });
const log = (lines: Activity[], events = [plan()], device: KeptLog = {}) => keptLogWith(device, lines, events, dayOf);

describe("what people said about a plan (WCW-261)", () => {
  it("one answer counts for everybody in the space, whoever gave it", () => {
    expect(log([said("kept", FRI + DAY, { by: "ana" })])).toEqual({ p: { a: "kept", day: "2027-01-15" } });
    expect(planToAsk([plan()], new Set(["s"]), log([said("kept", FRI + DAY, { by: "ana" })]), FRI + DAY)).toBeNull();
  });

  it("the newest answer stands, in whatever order the lines arrive", () => {
    const lines = [said("kept", FRI + 3 * DAY), said("missed", FRI + DAY), said("moved", FRI + 2 * DAY)];
    expect(log(lines).p.a).toBe("kept");
    expect(log([...lines].reverse()).p.a).toBe("kept");
  });

  it("an answer taken back is asked about again, also when this phone still has its own note of it", () => {
    const l = log([said("kept", FRI + DAY), said("reopened", FRI + DAY + 5000, { by: "ana" })], [plan()], { p: { a: "kept", day: "2027-01-15" } });
    expect(l).toEqual({});
    expect(planToAsk([plan()], new Set(["s"]), l, FRI + DAY + 9000)?.id).toBe("p");
  });

  it("answers from before stay as they are, and count until somebody says something newer", () => {
    const device: KeptLog = { old: { a: "kept", day: "2027-01-08" }, p: { a: "missed", day: "2027-01-15" } };
    expect(log([], [plan()], device)).toEqual(device);
    expect(log([said("kept", FRI + DAY)], [plan()], device)).toEqual({ old: device.old, p: { a: "kept", day: "2027-01-15" } });
  });

  it("a plan that has a later time since is asked about again; what it was before stays true", () => {
    const later = plan({ start: FRI + 7 * DAY, end: FRI + 7 * DAY + 7_200_000 });
    const l = log([said("kept", FRI + DAY)], [later]);
    expect(l).toEqual({ "p|2027-01-15": { a: "kept", day: "2027-01-15" } });
    expect(planToAsk([later], new Set(["s"]), l, FRI + 8 * DAY)?.id).toBe("p");
    // ...and then both evenings happened
    const both = log([said("kept", FRI + DAY), said("kept", FRI + 8 * DAY, { was: new Date(FRI + 7 * DAY).toISOString() })], [later]);
    expect(both).toEqual({ "p|2027-01-15": { a: "kept", day: "2027-01-15" }, p: { a: "kept", day: "2027-01-22" } });
    expect(streakState(both, "2027-01-23").weeks).toBe(2);
  });

  it("an evening this phone noted before answers were everybody's stays true once the plan moved on and somebody else answers for the new one", () => {
    const later = plan({ start: FRI + 7 * DAY, end: FRI + 7 * DAY + 7_200_000 }), device: KeptLog = { p: { a: "kept", day: "2027-01-15" } }, was = planWas(later, dayOf);
    const both = log([said("kept", FRI + 8 * DAY, { by: "ana", was })], [later], device);
    expect(both).toEqual({ "p|2027-01-15": { a: "kept", day: "2027-01-15" }, p: { a: "kept", day: "2027-01-22" } });
    expect(streakState(both, "2027-01-23").weeks).toBe(2);
    // ...but a note beside an answer of my own is that answer, before its day was put right
    expect(log([said("kept", FRI + 8 * DAY, { was })], [later], device)).toEqual({ p: { a: "kept", day: "2027-01-22" } });
    // ...and what was said about that very day, or an earlier one, counts instead of the note
    expect(log([said("missed", FRI + DAY, { by: "ana" })], [plan()], device)).toEqual({ p: { a: "missed", day: "2027-01-15" } });
  });

  it("a plan that is gone keeps its answer; one I can't come to is not my evening", () => {
    expect(log([said("kept", FRI + DAY)], [])).toEqual({ p: { a: "kept", day: "2027-01-15" } });
    expect(log([said("kept", FRI + DAY)], [plan({ rsvp: { me: "no" } })])).toEqual({});
    expect(log([said("kept", FRI + DAY)], [plan({ rsvp: { me: "going", ana: "no" } })]).p.a).toBe("kept");
  });

  it("a day put right afterwards is the same evening: the next word on it counts instead of the last one", () => {
    const thu = plan({ start: FRI - DAY, end: FRI - DAY + 7_200_000 }), was = new Date(FRI - DAY).toISOString(), first = said("kept", FRI + DAY);
    expect(answerFor([first], thu)).toBe("kept"); // put right alone changes nothing
    expect(log([first, said("missed", FRI + 2 * DAY, { was })], [thu])).toEqual({ p: { a: "missed", day: "2027-01-14" } });
    expect(log([first, said("reopened", FRI + 2 * DAY, { was })], [thu])).toEqual({});
    expect(log([said("kept", FRI + 2 * DAY, { was }), first], [thu])).toEqual({ p: { a: "kept", day: "2027-01-14" } });
    // ...also when the plan has had a later evening since, which counts on its own
    const next = plan({ start: FRI + 7 * DAY, end: FRI + 7 * DAY + 7_200_000 });
    const all = log([first, said("kept", FRI + 2 * DAY, { was }), said("kept", FRI + 8 * DAY, { was: new Date(FRI + 7 * DAY).toISOString() })], [next]);
    expect(Object.values(all).map((e) => e.day).sort()).toEqual(["2027-01-14", "2027-01-22"]);
  });

  it("a plan that moved, or didn't happen, is asked about at its new time, also when that has passed already", () => {
    const thu = plan({ start: FRI + 2 * DAY, end: FRI + 2 * DAY + 7_200_000 }), now = FRI + 4 * DAY;
    for (const a of ["moved", "missed"] as const) {
      const lines = [said(a, FRI + 3 * DAY)];
      expect(answerFor(lines, plan())).toBe(a);
      expect(answerFor(lines, thu)).toBeUndefined();
      expect(planToAsk([thu], new Set(["s"]), log(lines, [thu]), now)?.id).toBe("p");
      expect(log(lines, [thu])).toEqual({ "p|2027-01-15": { a, day: "2027-01-15" } }); // the week it left stays a gentle one
    }
  });

  it("a plan over several weeks holds the run together in each of them", () => {
    const MON = Date.parse("2027-01-04T00:00:00Z"), before = [0, 1, 2].map((w) => said("kept", MON - (w + 1) * 7 * DAY + DAY, { itemId: `w${w}`, was: undefined }));
    const trip = plan({ start: MON + 4 * DAY, end: MON + 21 * DAY }); // Fri 8 January to Sun 24 January
    const l = log([...before, said("kept", MON + 21 * DAY, { was: new Date(trip.start).toISOString() })], [trip]);
    expect(l.p).toEqual({ a: "kept", day: "2027-01-08", to: "2027-01-24" });
    expect(streakState(l, "2027-01-25", gentleDays(l, [])).weeks).toBe(4);
    expect(streakState(l, "2027-02-01", gentleDays(l, [])).weeks).toBe(4); // one quiet week since
    expect(streakState(l, "2027-02-08", gentleDays(l, [])).weeks).toBe(0); // two
    expect(log([said("kept", FRI + DAY)]).p).toEqual({ a: "kept", day: "2027-01-15" }); // one evening has no second day
  });

  it("a plan over several weeks holds them also once it is deleted or has a new date, and when it moved or didn't happen", () => {
    const MON = Date.parse("2027-01-04T00:00:00Z"), trip = plan({ start: MON + 4 * DAY, end: MON + 21 * DAY }), was = planWas(trip, dayOf);
    expect(was).toBe("2027-01-08T00:00:00.000Z/2027-01-25T00:00:00.000Z");
    expect(planWas(plan(), dayOf)).toBe(new Date(FRI).toISOString()); // an evening keeps its start and no more
    const held = { a: "kept", day: "2027-01-08", to: "2027-01-24" };
    expect(log([said("kept", MON + 21 * DAY, { was })], []).p).toEqual(held);
    expect(log([said("kept", MON + 21 * DAY, { was })], [plan({ start: MON + 60 * DAY, end: MON + 61 * DAY })])).toEqual({ "p|2027-01-08": held });
    for (const a of ["moved", "missed"] as const) {
      const l = log([said(a, MON + 21 * DAY, { was })], [trip]);
      expect(gentleDays(l, [])).toEqual(["2027-01-08", "2027-01-15", "2027-01-22"]);
    }
  });

  it("a night belongs to its evening: a party until two on Monday morning is Sunday's", () => {
    const sun = Date.parse("2027-01-17T20:00:00Z"), party = plan({ start: sun, end: sun + 6 * 3_600_000 });
    expect(planWas(party, dayOf)).toBe(new Date(sun).toISOString());
    expect(log([said("kept", sun + DAY, { was: planWas(party, dayOf) })], [party]).p).toEqual({ a: "kept", day: "2027-01-17" });
    expect(waitingDays([party], [], sun + DAY, dayOf)).toEqual([]);
  });

  it("the weeks of a long plan wait while it is on, and until somebody says how it was", () => {
    const MON = Date.parse("2027-01-04T00:00:00Z"), trip = plan({ start: MON + 4 * DAY, end: MON + 21 * DAY }), was = planWas(trip, dayOf);
    const waits = (at: number, lines: Activity[] = [], p = trip) => waitingDays([p], lines, at, dayOf);
    expect(waits(MON + 3 * DAY)).toEqual([]); // not begun
    expect(waits(MON + 5 * DAY)).toEqual(["2027-01-08"]);
    expect(waits(MON + 7 * DAY)).toEqual(["2027-01-08", "2027-01-15"]);
    expect(waits(MON + 23 * DAY)).toEqual(["2027-01-08", "2027-01-15", "2027-01-22"]); // over, and asked about
    expect(waits(MON + 29 * DAY)).toEqual([]); // nobody said anything for a week
    expect(waits(MON + 23 * DAY, [said("kept", MON + 22 * DAY, { was })])).toEqual([]);
    expect(waits(MON + 23 * DAY, [], { ...trip, rsvp: { me: "no" } })).toEqual([]);
    expect(waits(MON + 5 * DAY, [], plan({ start: MON + 4 * DAY, end: MON + 6 * DAY }))).toEqual([]); // inside one week
    // three weeks in a row, then away: they are there all the time
    const before = [0, 1, 2].map((w) => said("kept", MON - (w + 1) * 7 * DAY + DAY, { itemId: `w${w}`, was: undefined }));
    for (let d = 4; d < 28; d++) {
      const at = MON + d * DAY, l = log(before, [trip]);
      expect(streakState(l, dayOf(at), gentleDays(l, waits(at))).weeks, dayOf(at)).toBe(3);
    }
  });

  it("a plan whose day is put right after 'It happened' counts where it stands now", () => {
    const thu = plan({ start: FRI - DAY, end: FRI - DAY + 7_200_000 });
    expect(log([said("kept", FRI + DAY)], [thu])).toEqual({ p: { a: "kept", day: "2027-01-14" } });
    expect(log([said("missed", FRI + DAY)], [thu])).toEqual({ "p|2027-01-15": { a: "missed", day: "2027-01-15" } });
    expect(log([said("kept", FRI + DAY)], [plan({ start: FRI + 7 * DAY, end: FRI + 7 * DAY + 7_200_000 })])).toEqual({ "p|2027-01-15": { a: "kept", day: "2027-01-15" } }); // a later evening is another one
  });

  it("a line without its time, or with a damaged one, counts for the day it was written", () => {
    for (const was of [undefined, "soon", "soon/later"]) {
      expect(log([said("kept", FRI + DAY, { was })], []).p).toEqual({ a: "kept", day: "2027-01-16" });
      expect(log([said("kept", FRI + DAY, { was })]).p.day).toBe("2027-01-15"); // the plan is there to say so
    }
  });

  it("says what stands for one plan now", () => {
    expect(answerFor([said("kept", FRI + DAY)], plan())).toBe("kept");
    expect(answerFor([said("kept", FRI + DAY), said("reopened", FRI + 2 * DAY)], plan())).toBeUndefined();
    expect(answerFor([said("kept", FRI + DAY)], plan({ start: FRI + 7 * DAY }))).toBeUndefined();
    expect(answerFor([said("kept", FRI + DAY, { itemId: "q" })], plan())).toBeUndefined();
  });
});
