// WCW-199 (Muse queue item 9): forgiving weekly streak, freeze/repair, milestones.
// Weeks follow the local calendar day of the plan, so the boundary is tested in Europe/Prague.
process.env.TZ = "Europe/Prague";

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOGETHER_STEPS } from "./domain/togetherSteps";
import { atLocal, isoFromMs } from "./dates";
import { gentleDays, milestoneReached, nextMilestone, readPaused, repaired, streakState, type KeptLog } from "./domain/kept";

const k = (...days: string[]): KeptLog => Object.fromEntries(days.map((d, i) => [`p${i}`, { a: "kept" as const, day: d }]));

describe("weekly streak", () => {
  it("counts weeks in a row with a kept plan, this week still open", () => {
    const s = streakState(k("2026-12-01", "2026-12-08", "2026-12-15"), "2026-12-21");
    expect(s.weeks).toBe(3);
    expect(s.frozen).toBe(false);
    expect(s.marks.slice(-4)).toEqual(["kept", "kept", "kept", "open"]);
  });
  it("covers one quiet week on its own (freeze) and says so", () => {
    const s = streakState(k("2026-12-01", "2026-12-08"), "2026-12-21");
    expect(s).toMatchObject({ weeks: 2, frozen: true });
    expect(s.marks.slice(-4)).toEqual(["kept", "kept", "covered", "open"]);
  });
  it("a plan kept the week after repairs it and the run carries on", () => {
    const before = streakState(k("2026-12-01", "2026-12-08"), "2026-12-22");
    const after = streakState(k("2026-12-01", "2026-12-08", "2026-12-22"), "2026-12-22");
    expect(after).toMatchObject({ weeks: 3, frozen: false });
    expect(after.marks.slice(-3)).toEqual(["kept", "covered", "kept"]);
    expect(repaired(before, after)).toBe(true);
  });
  it("two quiet weeks in a row end the run quietly (no negative state)", () => {
    const s = streakState(k("2026-12-01", "2026-12-08"), "2026-12-28");
    expect(s).toMatchObject({ weeks: 0, frozen: false });
    expect(s.marks).not.toContain("covered");
  });
  it("moved, missed and low-battery weeks never end the run (WCW-260)", () => {
    const log: KeptLog = { ...k("2026-12-01"), m1: { a: "moved", day: "2026-12-08" }, m2: { a: "missed", day: "2026-12-15" } };
    expect(streakState(log, "2026-12-28").weeks).toBe(0);
    expect(streakState(log, "2026-12-28", gentleDays(log, ["2026-12-23"])).weeks).toBe(1);
    // A plan kept in such a week counts all the same.
    const all: KeptLog = { ...log, m3: { a: "kept", day: "2026-12-17" } };
    expect(streakState(all, "2026-12-28", gentleDays(all, [])).weeks).toBe(2);
  });
  it("a paused week is skipped and doesn't use the freeze", () => {
    const s = streakState(k("2026-11-24", "2026-12-15"), "2026-12-21", ["2026-12-02"]);
    // 30 Nov paused, 7 Dec covered, so both kept weeks count.
    expect(s.weeks).toBe(2);
    expect(s.marks.slice(-5)).toEqual(["kept", "paused", "covered", "kept", "open"]);
  });
  it("nothing kept: no streak, nothing frozen", () => {
    expect(streakState({}, "2026-12-21")).toMatchObject({ weeks: 0, frozen: false });
  });
  it("only kept answers count (moved and missed don't)", () => {
    const log: KeptLog = { a: { a: "moved", day: "2026-12-08" }, b: { a: "missed", day: "2026-12-15" } };
    expect(streakState(log, "2026-12-16").weeks).toBe(0);
  });
});

describe("week boundary in Europe/Prague", () => {
  it("Sunday 23:30 is last week, Monday 00:10 is this week", () => {
    const sun = isoFromMs(atLocal("2026-12-20", "23:30"));
    const mon = isoFromMs(atLocal("2026-12-21", "00:10"));
    expect([sun, mon]).toEqual(["2026-12-20", "2026-12-21"]);
    expect(streakState(k(sun), "2026-12-21").marks.slice(-2)).toEqual(["kept", "open"]);
    expect(streakState(k(mon), "2026-12-21").marks.slice(-2)).toEqual(["none", "kept"]);
  });
  it("is not thrown off by the clocks changing (29 Mar 2027)", () => {
    const s = streakState(k("2027-03-21", "2027-03-28", "2027-03-29"), "2027-03-29");
    expect(s.weeks).toBe(3);
  });
  it("crosses the new year", () => {
    expect(streakState(k("2026-12-24", "2026-12-31", "2027-01-05"), "2027-01-06").weeks).toBe(3);
  });
});

describe("a long run (WCW-261)", () => {
  // A plan kept every week for 40 weeks, but for two in a row that somebody paused.
  const back = (w: number, today: string) => isoFromMs(atLocal(today, "12:00") - w * 7 * 86_400_000);
  it("is held together by its paused weeks for as long as it is counted", () => {
    for (const age of [25, 26, 27, 40, 57]) {
      const today = "2027-12-15", quiet = [age, age + 1], weeks = Array.from({ length: 59 }, (_, w) => w).filter((w) => !quiet.includes(w));
      const s = streakState(k(...weeks.map((w) => back(w, today))), today, readPaused(JSON.stringify(quiet.map((w) => back(w, today))), today));
      expect(s.weeks, `paused ${age} weeks ago`).toBe(57);
    }
  });
  it("a week with a plan kept is filled, also where another plan of it moved and the run has ended since", () => {
    const today = "2027-03-10", log = { ...k(back(7, today), back(6, today), back(3, today), back(2, today), back(1, today)), m: { a: "moved" as const, day: back(7, today) } };
    expect(streakState(log, today, gentleDays(log, [])).marks).toEqual(["kept", "kept", "none", "none", "kept", "kept", "kept", "open"]);
  });
});

describe("milestones 2/4/8/12", () => {
  it("fires once when crossed", () => {
    expect(milestoneReached(1, 2)).toBe(2);
    expect(milestoneReached(3, 4)).toBe(4);
    expect(milestoneReached(4, 4)).toBeNull();
    expect(milestoneReached(5, 6)).toBeNull();
    expect(milestoneReached(11, 12)).toBe(12);
  });
  it("is the number the run stands at: one that was jumped over, because a gap closed, isn't named", () => {
    expect(milestoneReached(0, 7)).toBeNull();
    expect(milestoneReached(0, 8)).toBe(8);
  });
  it("names the next one", () => {
    expect(nextMilestone(0)).toBe(2);
    expect(nextMilestone(4)).toBe(8);
    expect(nextMilestone(12)).toBeNull();
  });
});

describe("streak counts", () => {
  it("every streak step is in the counter list and the migration; the newest migration keeps all steps", () => {
    const sql = readFileSync("supabase/migrations/20261220170000_weekly_streak.sql", "utf8");
    for (const s of ["streak_view", "streak_frozen", "streak_repaired", "streak_milestone", "kudos", "recap_share"]) expect(TOGETHER_STEPS).toContain(s);
    const latest = readFileSync("supabase/migrations/20261230090500_wave1_counts.sql", "utf8");
    for (const s of TOGETHER_STEPS) expect(latest).toContain(`'${s}'`);
  });
});
