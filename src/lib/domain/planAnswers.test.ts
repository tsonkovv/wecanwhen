import { describe, expect, it } from "vitest";
import type { Activity, PlanAction } from "./activity";
import { gentleDays, planToAsk, streakState, type KeptLog } from "./kept";
import { answerFor, keptLogWith } from "./planAnswers";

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

  it("a line without its time, or with a damaged one, counts for the day it was written", () => {
    expect(log([said("kept", FRI + DAY, { was: undefined })]).p.day).toBe("2027-01-16");
    expect(log([said("kept", FRI + DAY, { was: "soon" })]).p.day).toBe("2027-01-16");
  });

  it("says what stands for one plan now", () => {
    expect(answerFor([said("kept", FRI + DAY)], plan())).toBe("kept");
    expect(answerFor([said("kept", FRI + DAY), said("reopened", FRI + 2 * DAY)], plan())).toBeUndefined();
    expect(answerFor([said("kept", FRI + DAY)], plan({ start: FRI + 7 * DAY }))).toBeUndefined();
    expect(answerFor([said("kept", FRI + DAY, { itemId: "q" })], plan())).toBeUndefined();
  });
});
