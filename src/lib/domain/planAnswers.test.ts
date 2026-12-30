import { describe, expect, it } from "vitest";
import type { Activity, PlanAction } from "./activity";
import { planToAsk, streakState, type KeptLog } from "./kept";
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
