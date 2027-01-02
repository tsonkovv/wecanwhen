process.env.TZ = "Europe/Prague";
import { describe, expect, it } from "vitest";
import { atLocal } from "./dates";
import { nextDays, weekEntries } from "./setupWeek";

const t = [{ spaceId: "p", memberId: "me" }, { spaceId: "s", memberId: "me" }];

describe("setup's first week (WCW-167)", () => {
  it("lists the next 7 days from today", () => {
    expect(nextDays("2026-12-19")).toEqual(["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"]);
  });
  it("turns painted shifts and free evenings into entries in every space", () => {
    const e = weekEntries({ "2026-12-21": "night", "2026-12-22": "off", "2026-12-23": "evening" }, t);
    expect(e).toHaveLength(6);
    const night = e.find((x) => x.spaceId === "p" && x.status === "busy")!;
    expect(night.start).toBe(atLocal("2026-12-21", "22:00"));
    expect(night.end).toBe(atLocal("2026-12-22", "06:00")); // past midnight
    const ev = e.find((x) => x.spaceId === "s" && x.start === atLocal("2026-12-23", "18:00"))!;
    expect(ev).toMatchObject({ status: "free", end: atLocal("2026-12-23", "22:00") });
    expect(e.every((x) => !("label" in x) || x.label === undefined)).toBe(true);
  });
  it("copies the week onto the next one when asked", () => {
    const e = weekEntries({ "2026-12-21": "early" }, [t[0]], true);
    expect(e.map((x) => x.start)).toEqual([atLocal("2026-12-21", "06:00"), atLocal("2026-12-28", "06:00")]);
  });
  it("ignores anything it doesn't know", () => {
    expect(weekEntries({ "2026-12-21": "nope" }, t)).toEqual([]);
  });
});
