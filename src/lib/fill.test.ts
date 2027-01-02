// WCW-041: repeat last week, copy a day forward, imported busy times. Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { addDays, hhmmFromMs, intervalFrom, isoFromMs, weekDays } from "./dates";
import { busyEntries, copyDayForward, freeAround, repeatLastWeek, rotationEntries } from "./fill";
import { rotationById } from "./domain/rotation";
import type { AvailabilityEntry } from "./store";

const entry = (id: string, memberId: string, day: string, from: string, to: string, status: "free" | "busy" = "free"): AvailabilityEntry =>
  ({ id, spaceId: "s", memberId, status, ...intervalFrom(day, from, to) });
const show = (e: { start: number; end: number; memberId: string; status: string }) =>
  `${e.memberId} ${isoFromMs(e.start)} ${hhmmFromMs(e.start)}-${hhmmFromMs(e.end)} ${e.status}`;

describe("repeatLastWeek", () => {
  const days = weekDays("2027-05-17");
  it("fills empty days from the same weekday a week earlier, per person", () => {
    const list = [
      entry("1", "a", "2027-05-10", "18:00", "22:00"),
      entry("2", "a", "2027-05-11", "22:00", "06:00", "busy"), // overnight
      entry("3", "b", "2027-05-10", "09:00", "17:00", "busy"),
      entry("4", "b", "2027-05-17", "10:00", "12:00"), // b already filled Monday this week
    ];
    expect(repeatLastWeek(list, "s", ["a", "b"], days).map(show)).toEqual([
      "a 2027-05-17 18:00-22:00 free",
      "a 2027-05-18 22:00-06:00 busy",
    ]);
  });

  it("keeps wall-clock times across the spring clock change", () => {
    const list = [entry("1", "a", "2027-03-22", "07:00", "19:00", "busy")];
    const out = repeatLastWeek(list, "s", ["a"], weekDays("2027-03-29"));
    expect(out.map(show)).toEqual(["a 2027-03-29 07:00-19:00 busy"]);
    expect(out[0].end - out[0].start).toBe(12 * 3_600_000);
  });

  it("other spaces are left alone", () => {
    const other = { ...entry("1", "a", "2027-05-10", "18:00", "22:00"), spaceId: "t" };
    expect(repeatLastWeek([other], "s", ["a"], days)).toEqual([]);
  });
});

describe("copyDayForward", () => {
  it("copies one day onto later empty days in the week", () => {
    const days = weekDays("2027-05-17");
    const list = [entry("1", "a", "2027-05-18", "17:00", "22:00"), entry("2", "a", "2027-05-20", "08:00", "09:00", "busy")];
    expect(copyDayForward(list, "s", "a", "2027-05-18", days).map((e) => isoFromMs(e.start)))
      .toEqual(["2027-05-19", "2027-05-21", "2027-05-22", "2027-05-23"]);
    expect(copyDayForward(list, "s", "a", addDays("2027-05-23", 0), days)).toEqual([]);
  });
});

describe("busyEntries", () => {
  it("adds only the parts not already marked busy, so importing twice adds nothing", () => {
    const have = [entry("1", "a", "2027-05-10", "10:00", "11:00", "busy")];
    const iv = intervalFrom("2027-05-10", "09:00", "12:00");
    const out = busyEntries(have, "s", "a", [iv]);
    expect(out.map(show)).toEqual(["a 2027-05-10 09:00-10:00 busy", "a 2027-05-10 11:00-12:00 busy"]);
    const again = busyEntries([...have, ...out.map((e, i) => ({ ...e, id: `n${i}` }))], "s", "a", [iv]);
    expect(again).toEqual([]);
  });
});

describe("freeAround", () => {
  it("marks waking hours free around busy times, only on days without free entries", () => {
    const list = [
      entry("1", "a", "2027-05-10", "09:00", "17:00", "busy"),
      entry("2", "a", "2027-05-11", "18:00", "20:00"),
    ];
    expect(freeAround(list, "s", "a", ["2027-05-10", "2027-05-11"]).map(show)).toEqual([
      "a 2027-05-10 08:00-09:00 free",
      "a 2027-05-10 17:00-22:00 free",
    ]);
  });
  it("the morning after 24 hours on duty is sleep, not free (WCW-252)", () => {
    const list = [entry("1", "a", "2027-05-10", "08:00", "08:00", "busy"), entry("2", "a", "2027-05-12", "22:00", "06:00", "busy")];
    expect(freeAround(list, "s", "a", ["2027-05-11", "2027-05-13"]).map(show)).toEqual(["a 2027-05-11 15:00-22:00 free", "a 2027-05-13 08:00-22:00 free"]);
  });
});

describe("rotationEntries", () => {
  it("4 on 4 off days: busy 07–19 on working days, free 08–22 off, empty days only", () => {
    const r = rotationById("4on4off-day")!;
    const days = Array.from({ length: 9 }, (_, i) => addDays("2027-05-10", i));
    const have = [entry("x", "a", "2027-05-11", "10:00", "12:00")];
    const out = rotationEntries(have, "s", "a", r, "2027-05-10", days).map(show);
    expect(out[0]).toBe("a 2027-05-10 07:00-19:00 busy");
    expect(out.some((x) => x.includes("2027-05-11"))).toBe(false); // already filled
    expect(out).toContain("a 2027-05-14 08:00-22:00 free");
    expect(out[1]).toBe("a 2027-05-10 19:00-22:00 free"); // the evening after a day shift
    expect(out).toContain("a 2027-05-18 07:00-19:00 busy"); // cycle restarts on day 8
  });

  it("free after a day shift can be turned off, and never follows a night", () => {
    const r = rotationById("4on4off-day")!;
    expect(rotationEntries([], "s", "a", r, "2027-05-10", ["2027-05-10"], true, false).map(show)).toEqual(["a 2027-05-10 07:00-19:00 busy"]);
    const nights = rotationEntries([], "s", "a", rotationById("4on4off-night")!, "2027-05-10", ["2027-05-10"], true, true);
    expect(nights.map(show)).toEqual(["a 2027-05-10 19:00-07:00 busy"]);
  });

  it("nights run past midnight; 24 h shifts last 24 h; weekly patterns follow the calendar", () => {
    const nights = rotationEntries([], "s", "a", rotationById("4on4off-night")!, "2027-05-10", ["2027-05-10"]);
    expect(nights.map(show)).toEqual(["a 2027-05-10 19:00-07:00 busy"]);
    const fire = rotationEntries([], "s", "a", rotationById("24-48")!, "2027-05-10", ["2027-05-10", "2027-05-11", "2027-05-13"], false);
    expect(fire.map(show)).toEqual(["a 2027-05-10 08:00-08:00 busy", "a 2027-05-13 08:00-08:00 busy"]);
    expect(fire[0].end - fire[0].start).toBe(24 * 3_600_000);
    // The day after one begins at 15:00: its morning was offered as time together (WCW-252).
    const off = rotationEntries([], "s", "a", rotationById("24-48")!, "2027-05-10", ["2027-05-11", "2027-05-12"]);
    expect(off.map(show)).toEqual(["a 2027-05-11 15:00-22:00 free", "a 2027-05-12 08:00-22:00 free"]);
    const office = rotationEntries([], "s", "a", rotationById("office")!, "1999-01-01", ["2027-05-14", "2027-05-15"], false);
    expect(office.map(show)).toEqual(["a 2027-05-14 09:00-17:00 busy"]); // Friday works, Saturday off (offFree false turns the evening off too)
  });

  it("a night shift on the spring-forward night is 11 hours", () => {
    const out = rotationEntries([], "s", "a", rotationById("4on4off-night")!, "2027-03-27", ["2027-03-27"]);
    expect(out[0].end - out[0].start).toBe(11 * 3_600_000);
  });
});
