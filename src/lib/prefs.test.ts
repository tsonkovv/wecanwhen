import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, hour12, localeWeekStart, parsePrefs, settingsChanged, weekStartDay } from "./prefs";
import { startOfWeek } from "./dates";

describe("parsePrefs", () => {
  it("gives defaults for nothing, junk and arrays", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{oops")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("[1,2]")).toEqual(DEFAULT_PREFS);
  });
  it("keeps valid fields and drops invalid ones one by one", () => {
    const p = parsePrefs(JSON.stringify({ accent: "ocean", textSize: "huge", clock: "24", hidden: ["polls", "nope", "polls"], haptics: "yes", todayHidden: ["tasks"] }));
    expect(p.accent).toBe("ocean");
    expect(p.textSize).toBe("m");
    expect(p.clock).toBe("24");
    expect(p.hidden).toEqual(["polls"]);
    expect(p.haptics).toBe(true);
    expect(p.todayHidden).toEqual(["tasks"]);
  });
  it("keeps a known style and falls back to Paper (WCW-076)", () => {
    expect(parsePrefs(JSON.stringify({ look: "dusk" })).look).toBe("dusk");
    expect(parsePrefs(JSON.stringify({ look: "neon" })).look).toBe("paper");
  });
  it("keeps setup answers only when they are known values (WCW-061)", () => {
    expect(parsePrefs(JSON.stringify({ work: "nights" }))).toMatchObject({ work: "nights" });
    expect(parsePrefs(JSON.stringify({ work: "astronaut" }))).toMatchObject({ work: null });
    // No age is kept (WCW-D102): an older stored age range is not read back.
    expect(parsePrefs(JSON.stringify({ work: "days", ageRange: "35-44" }))).not.toHaveProperty("ageRange");
    expect(parsePrefs(JSON.stringify({ area: "  Old   Town  " })).area).toBe("Old Town");
    expect(parsePrefs(JSON.stringify({ area: "x".repeat(200) })).area).toHaveLength(60);
    expect(parsePrefs(JSON.stringify({ area: "   " })).area).toBeNull();
    // Closed "Bring your people" cards (WCW-090): string ids only, no repeats.
    expect(parsePrefs(JSON.stringify({ inviteHidden: ["s1", "s1", 4, "", null, "s2"] })).inviteHidden).toEqual(["s1", "s2"]);
    expect(parsePrefs(JSON.stringify({ inviteHidden: "s1" })).inviteHidden).toEqual([]);
  });
});

describe("week start", () => {
  it("follows the locale on auto", () => {
    expect(localeWeekStart("en-US")).toBe(0);
    expect(localeWeekStart("cs-CZ")).toBe(1);
    expect(localeWeekStart("en-GB")).toBe(1);
  });
  it("uses the chosen day", () => {
    expect(weekStartDay({ ...DEFAULT_PREFS, weekStart: "sun" })).toBe(0);
    expect(weekStartDay({ ...DEFAULT_PREFS, weekStart: "sat" })).toBe(6);
    expect(weekStartDay({ ...DEFAULT_PREFS, weekStart: "mon" })).toBe(1);
  });
  it("startOfWeek moves back to the chosen first day", () => {
    // 2026-12-16 is a Wednesday.
    expect(startOfWeek("2026-12-16")).toBe("2026-12-14");
    expect(startOfWeek("2026-12-16", 0)).toBe("2026-12-13");
    expect(startOfWeek("2026-12-16", 6)).toBe("2026-12-12");
    expect(startOfWeek("2026-12-13", 0)).toBe("2026-12-13");
    expect(startOfWeek("2026-12-12", 6)).toBe("2026-12-12");
    expect(startOfWeek("2026-12-13", 1)).toBe("2026-12-07");
  });
});

describe("clock", () => {
  it("maps the setting to hour12", () => {
    expect(hour12({ ...DEFAULT_PREFS, clock: "auto" })).toBeUndefined();
    expect(hour12({ ...DEFAULT_PREFS, clock: "12" })).toBe(true);
    expect(hour12({ ...DEFAULT_PREFS, clock: "24" })).toBe(false);
  });
});

describe("settingsChanged (WCW-223)", () => {
  it("is quiet on a new phone, and about answers and the language, which a reset keeps", () => {
    expect(settingsChanged(DEFAULT_PREFS)).toBe(false);
    expect(settingsChanged({ ...DEFAULT_PREFS, work: "days", area: "Letná", language: "cs" })).toBe(false);
  });
  it("sees a setting that differs", () => {
    expect(settingsChanged({ ...DEFAULT_PREFS, clock: "24" })).toBe(true);
    expect(settingsChanged({ ...DEFAULT_PREFS, logStreak: false })).toBe(true);
  });
  it("is quiet about the month view, which is where you left the calendar and not a setting (WCW-226)", () => {
    expect(parsePrefs(JSON.stringify({ calendarMonth: true })).calendarMonth).toBe(true);
    expect(parsePrefs(JSON.stringify({ calendarMonth: "yes" })).calendarMonth).toBe(false);
    expect(settingsChanged({ ...DEFAULT_PREFS, calendarMonth: true })).toBe(false);
  });
});
