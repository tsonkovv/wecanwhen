import { describe, expect, it } from "vitest";
import { isRepeat, nextAssignee, nextDue, occurrence, repeatLabel, repeatShort, type Repeat } from "./repeat";

// 2026-12-15 is a Tuesday
const bins: Repeat = { every: "week", interval: 1, start: "2026-12-15" };

describe("nextDue", () => {
  it("bins every Tuesday: done on the day moves to next Tuesday", () => {
    expect(nextDue(bins, "2026-12-15", "2026-12-15")).toBe("2026-12-22");
  });
  it("done early (Monday) still moves to the Tuesday after this one", () => {
    expect(nextDue(bins, "2026-12-15", "2026-12-14")).toBe("2026-12-22");
  });
  it("done late skips missed weeks instead of piling them up", () => {
    expect(nextDue(bins, "2026-12-15", "2027-01-07")).toBe("2027-01-12");
  });
  it("every 2 weeks keeps the fortnight rhythm from the start", () => {
    const r: Repeat = { ...bins, interval: 2 };
    expect(nextDue(r, "2026-12-15", "2026-12-15")).toBe("2026-12-29");
    expect(nextDue(r, "2026-12-29", "2027-01-06")).toBe("2027-01-12");
  });
  it("every day", () => {
    expect(nextDue({ every: "day", interval: 1, start: "2026-12-30" }, "2026-12-31", "2026-12-31")).toBe("2027-01-01");
  });
  it("crosses the clock change without shifting a day (dates, not instants)", () => {
    expect(nextDue({ every: "week", interval: 1, start: "2027-03-23" }, "2027-03-23", "2027-03-23")).toBe("2027-03-30");
  });
  it("monthly on the 31st clamps to short months, then returns to the 31st", () => {
    const r: Repeat = { every: "month", interval: 1, start: "2027-01-31" };
    expect(nextDue(r, "2027-01-31", "2027-01-31")).toBe("2027-02-28");
    expect(nextDue(r, "2027-02-28", "2027-02-28")).toBe("2027-03-31");
    expect(nextDue(r, "2027-03-31", "2027-03-15")).toBe("2027-04-30");
  });
  it("monthly done late skips to the next one after today", () => {
    const r: Repeat = { every: "month", interval: 1, start: "2027-01-31" };
    expect(nextDue(r, "2027-01-31", "2027-03-15")).toBe("2027-03-31");
  });
  it("leap years", () => {
    expect(occurrence({ every: "month", interval: 12, start: "2028-02-29" }, 1)).toBe("2029-02-28");
    expect(occurrence({ every: "month", interval: 1, start: "2028-01-31" }, 1)).toBe("2028-02-29");
  });
  it("a start still in the future stays put", () => {
    expect(nextDue(bins, undefined, "2026-12-01")).toBe("2026-12-15");
  });
});

describe("nextAssignee", () => {
  const r: Repeat = { ...bins, rotate: ["me", "jamie", "sam"] };
  it("passes the turn along and wraps round", () => {
    expect(nextAssignee(r, "me", ["me", "jamie", "sam"])).toBe("jamie");
    expect(nextAssignee(r, "sam", ["me", "jamie", "sam"])).toBe("me");
  });
  it("skips people who left the space", () => {
    expect(nextAssignee(r, "me", ["me", "sam"])).toBe("sam");
  });
  it("starts the rotation when nobody owns it", () => {
    expect(nextAssignee(r, undefined, ["me", "jamie", "sam"])).toBe("me");
  });
  it("keeps the owner without a rotation", () => {
    expect(nextAssignee(bins, "jamie", ["me", "jamie"])).toBe("jamie");
    expect(nextAssignee({ ...bins, rotate: ["gone"] }, "jamie", ["me", "jamie"])).toBe("jamie");
  });
});

describe("labels and shape", () => {
  it("labels", () => {
    expect(repeatLabel({ every: "week", interval: 1 })).toBe("Every week");
    expect(repeatLabel({ every: "week", interval: 2 })).toBe("Every 2 weeks");
    expect(repeatShort({ every: "week", interval: 1 })).toBe("Weekly");
    expect(repeatShort({ every: "week", interval: 2 })).toBe("Every 2 weeks");
  });
  it("isRepeat accepts sound rules and refuses damaged ones", () => {
    expect(isRepeat(bins)).toBe(true);
    expect(isRepeat({ ...bins, rotate: ["a", "b"] })).toBe(true);
    expect(isRepeat({ ...bins, every: "year" })).toBe(false);
    expect(isRepeat({ ...bins, interval: 0 })).toBe(false);
    expect(isRepeat({ ...bins, start: "15/12/2026" })).toBe(false);
    expect(isRepeat({ ...bins, rotate: [1] })).toBe(false);
    expect(isRepeat(null)).toBe(false);
  });
});
