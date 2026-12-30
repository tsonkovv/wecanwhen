// Roadmap 2026-12-20 Batch C: plan-kept check-in (moved), streak with pause weeks, monthly recap.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { atLocal } from "./dates";
import { monthRecap, readLog, readPaused, recapMonthFor, streakWeeks, type KeptLog } from "./domain/kept";

describe("plan-kept check-in (C3)", () => {
  it("keeps a 'moved' answer", () => {
    expect(readLog(JSON.stringify({ a: { a: "moved", day: "2026-12-01" }, b: { a: "nope", day: "2026-12-01" } }))).toEqual({ a: { a: "moved", day: "2026-12-01" } });
  });
  it("moved neither counts toward nor breaks the streak", () => {
    // Two quiet weeks (one only "moved") end the run, so the moved week didn't count.
    const log: KeptLog = { a: { a: "kept", day: "2026-11-24" }, m: { a: "moved", day: "2026-12-01" }, b: { a: "moved", day: "2026-12-08" }, c: { a: "kept", day: "2026-12-15" } };
    expect(streakWeeks(log, "2026-12-16")).toBe(1);
  });
});

describe("streak without guilt (C2)", () => {
  const log: KeptLog = { a: { a: "kept", day: "2026-12-01" }, c: { a: "kept", day: "2026-12-15" } };
  it("a paused week is skipped, not broken", () => {
    expect(streakWeeks(log, "2026-12-16", ["2026-12-09"])).toBe(2);
  });
  it("pausing this week keeps last week's streak alive", () => {
    // WCW-199: the quiet week of 7 Dec is covered (freeze), so the run is 2 kept weeks.
    expect(streakWeeks(log, "2026-12-23", ["2026-12-21"])).toBe(2);
    expect(streakWeeks(log, "2026-12-30", ["2026-12-21"])).toBe(2);
    // Without the pause, 21 Dec is the covered week and 7 Dec can't be covered too... but 14 Dec kept repairs it.
    expect(streakWeeks(log, "2026-12-30")).toBe(2);
    // Two quiet weeks in a row (21 and 28 Dec) end it, quietly.
    expect(streakWeeks(log, "2027-01-06")).toBe(0);
  });
  it("reads only real days, drops old pauses", () => {
    expect(readPaused(JSON.stringify(["2026-12-21", "x", 4, "2025-10-01"]), "2026-12-21")).toEqual(["2026-12-21"]);
  });
});

describe("monthly recap (C1)", () => {
  const plan = (id: string, day: string, from: string, to: string, spaceId = "s") => ({ id, spaceId, title: id, start: atLocal(day, from), end: atLocal(day, to) });
  it("counts shared plans in the month, how they went, and hours together", () => {
    const plans = [plan("a", "2026-11-03", "19:00", "22:00"), plan("b", "2026-11-20", "18:00", "20:00"), plan("c", "2026-11-25", "18:00", "20:00"), plan("d", "2026-12-02", "18:00", "20:00"), plan("e", "2026-11-04", "18:00", "20:00", "solo")];
    const log: KeptLog = { a: { a: "kept", day: "2026-11-03" }, b: { a: "missed", day: "2026-11-20" }, c: { a: "moved", day: "2026-11-25" } };
    const r = monthRecap(plans, new Map([["s", 2]]), log, "2026-11");
    expect(r).toMatchObject({ month: "2026-11", plans: 3, kept: 1, moved: 1, hours: 3, people: 2 }); // the evening that moved wasn’t one together
    // A weekend away counts, but nobody was together for all of its hours.
    expect(monthRecap([...plans, { ...plan("w", "2026-11-07", "00:00", "23:00"), allDay: true }], new Map([["s", 2]]), { ...log, w: { a: "kept", day: "2026-11-07" } }, "2026-11")).toMatchObject({ plans: 4, kept: 2, hours: 3 });
  });
  it("is offered in the first week of the next month only", () => {
    expect(recapMonthFor("2027-01-03")).toBe("2026-12");
    expect(recapMonthFor("2026-12-07")).toBe("2026-11");
    expect(recapMonthFor("2026-12-08")).toBeNull();
  });
});
