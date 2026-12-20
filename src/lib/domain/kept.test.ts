import { describe, expect, it } from "vitest";
import { planToAsk, readLog, streakWeeks, trimLog, type KeptLog } from "./kept";

const H = 3_600_000;
const now = Date.UTC(2026, 11, 19, 12);
const plan = (id: string, endAgoH: number, spaceId = "s") => ({ id, spaceId, title: id, start: now - (endAgoH + 2) * H, end: now - endAgoH * H });

describe("kept plans", () => {
  it("asks about the newest passed shared plan of the last week, once", () => {
    const shared = new Set(["s"]);
    const plans = [plan("old", 24 * 8), plan("a", 30), plan("b", 3), plan("solo", 1, "me"), plan("future", -5)];
    expect(planToAsk(plans, shared, {}, now)?.id).toBe("b");
    expect(planToAsk(plans, shared, { b: { a: "kept", day: "2026-12-19" } }, now)?.id).toBe("a");
    expect(planToAsk(plans, shared, {}, now, ["b", "a"])).toBeNull();
  });

  it("counts weeks in a row with a kept plan; a missed plan never breaks it", () => {
    const log: KeptLog = {
      a: { a: "kept", day: "2026-12-02" }, // week of Mon 30 Nov
      b: { a: "kept", day: "2026-12-08" }, // week of 7 Dec
      c: { a: "missed", day: "2026-12-15" },
      d: { a: "kept", day: "2026-12-17" }, // week of 14 Dec
    };
    expect(streakWeeks(log, "2026-12-19")).toBe(3);
    // Nothing kept yet in the week of 21 Dec: the streak still stands until that week ends.
    expect(streakWeeks(log, "2026-12-22")).toBe(3);
    // WCW-199: one quiet week (21 Dec) is covered; a second one (28 Dec) ends the run.
    expect(streakWeeks(log, "2026-12-29")).toBe(3);
    expect(streakWeeks(log, "2027-01-05")).toBe(0);
    expect(streakWeeks({}, "2026-12-19")).toBe(0);
  });

  it("drops answers older than half a year and malformed entries", () => {
    expect(Object.keys(trimLog({ x: { a: "kept", day: "2026-01-01" }, y: { a: "kept", day: "2026-12-01" } }, "2026-12-19"))).toEqual(["y"]);
    expect(readLog('{"a":{"a":"kept","day":"2026-12-01"},"b":{"a":"maybe","day":"x"}}')).toEqual({ a: { a: "kept", day: "2026-12-01" } });
    expect(readLog("nope")).toEqual({});
  });
});
