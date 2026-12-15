// WCW-056: paint shifts. Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { addMonths, cleanStamps, monthGrid, paintDay, repeatPattern, stampHours, stampOn, STARTER_STAMPS, type Stamp } from "./paint";
import type { AvailabilityEntry } from "./store";

const night: Stamp = { id: "n", name: "Night", status: "busy", from: "22:00", to: "06:00", hue: "blue" };
const early: Stamp = { id: "e", name: "Early", status: "busy", from: "06:00", to: "14:00", hue: "yellow" };
const off: Stamp = { id: "o", name: "Off", status: "free", from: "08:00", to: "22:00", hue: "green" };
const stamps = [night, early, off];
const me = { spaceId: "s", memberId: "me" };
const both = [me, { spaceId: "t", memberId: "me" }];
let n = 0;
/** Applies a step like the store does, so the next paint sees the result. */
const run = (list: AvailabilityEntry[], step: ReturnType<typeof paintDay>) =>
  step ? [...list.filter((a) => !step.remove.some((r) => r.id === a.id)), ...step.add.map((a) => ({ ...a, id: `x${++n}` }))] : list;
const show = (e: { start: number; end: number; spaceId: string; status: string }) =>
  `${e.spaceId} ${isoFromMs(e.start)} ${hhmmFromMs(e.start)}-${isoFromMs(e.end)} ${hhmmFromMs(e.end)} ${e.status}`;

describe("paintDay", () => {
  it("paints a night that runs into the next morning, in every target space", () => {
    const out = run([], paintDay([], both, "2027-05-17", night));
    expect(out.map(show)).toEqual(["s 2027-05-17 22:00-2027-05-18 06:00 busy", "t 2027-05-17 22:00-2027-05-18 06:00 busy"]);
    expect(stampOn(out, stamps, me, "2027-05-17")).toBe(night);
    // The morning after belongs to the night: the next day itself is still empty.
    expect(stampOn(out, stamps, me, "2027-05-18")).toBeNull();
  });

  it("painting the next day keeps the night that ends that morning", () => {
    let list = run([], paintDay([], [me], "2027-05-17", night));
    list = run(list, paintDay(list, [me], "2027-05-18", early));
    expect(list.map(show)).toEqual(["s 2027-05-17 22:00-2027-05-18 06:00 busy", "s 2027-05-18 06:00-2027-05-18 14:00 busy"]);
  });

  it("replaces what a day had and does nothing when it already wears that shift", () => {
    let list = run([], paintDay([], [me], "2027-05-17", early));
    list = run(list, paintDay(list, [me], "2027-05-17", off));
    expect(list.map(show)).toEqual(["s 2027-05-17 08:00-2027-05-17 22:00 free"]);
    expect(paintDay(list, [me], "2027-05-17", off)).toBeNull();
  });

  it("erases a day, and erasing an empty day is a no-op", () => {
    const list = run([], paintDay([], [me], "2027-05-17", off));
    expect(run(list, paintDay(list, [me], "2027-05-17", null))).toEqual([]);
    expect(paintDay([], [me], "2027-05-17", null)).toBeNull();
  });

  it("leaves other people and other spaces alone", () => {
    const theirs: AvailabilityEntry = { id: "p", spaceId: "s", memberId: "pat", status: "busy", ...intervalFrom("2027-05-17", "09:00", "17:00") };
    const step = paintDay([theirs], [me], "2027-05-17", null);
    expect(step).toBeNull();
  });

  it("a night over the spring clock change is one hour shorter, same wall-clock times", () => {
    const out = run([], paintDay([], [me], "2027-03-27", night));
    expect(out.map(show)).toEqual(["s 2027-03-27 22:00-2027-03-28 06:00 busy"]);
    expect(out[0].end - out[0].start).toBe(7 * 3_600_000);
    expect(stampOn(out, stamps, me, "2027-03-27")).toBe(night);
  });

  it("a night over the autumn clock change is one hour longer", () => {
    const out = run([], paintDay([], [me], "2027-10-30", night));
    expect(out[0].end - out[0].start).toBe(9 * 3_600_000);
  });

  it("shows times entered another way as other, not as a shift", () => {
    const own: AvailabilityEntry = { id: "q", spaceId: "s", memberId: "me", status: "busy", ...intervalFrom("2027-05-17", "09:00", "17:00") };
    expect(stampOn([own], stamps, me, "2027-05-17")).toBe("other");
  });
});

describe("stamps", () => {
  it("cleans stored buttons: bad rows dropped, names trimmed, unknown colour defaulted", () => {
    expect(cleanStamps("x")).toBeNull();
    const out = cleanStamps([
      { id: "a", name: "  Early shift long name  ", status: "busy", from: "06:00", to: "14:00", hue: "teal" },
      { id: "a", name: "dup", status: "busy", from: "06:00", to: "14:00", hue: "blue" },
      { id: "b", name: "Bad", status: "maybe", from: "06:00", to: "14:00", hue: "blue" },
      { id: "c", name: "Bad time", status: "free", from: "25:00", to: "14:00", hue: "blue" },
    ])!;
    expect(out).toEqual([{ id: "a", name: "Early shift", status: "busy", from: "06:00", to: "14:00", hue: "orange" }]);
  });

  it("starters are valid and hours read right, overnight and 24 h included", () => {
    expect(cleanStamps(STARTER_STAMPS)).toEqual(STARTER_STAMPS);
    expect(stampHours(night)).toBe(8);
    expect(stampHours({ from: "08:00", to: "08:00" })).toBe(24);
  });
});

describe("month grid", () => {
  it("puts the 1st under its weekday for the chosen week start", () => {
    // 1 Dec 2026 is a Tuesday.
    expect(monthGrid("2026-12", 1).slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(monthGrid("2026-12", 0).slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(monthGrid("2026-12", 1).filter(Boolean)).toHaveLength(31);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
  });
});

describe("repeatPattern", () => {
  it("repeats a 4-on-4-off cycle and keeps nights whole, over a clock change too", () => {
    let list: AvailabilityEntry[] = [];
    for (let i = 0; i < 4; i++) list = run(list, paintDay(list, [me], `2027-03-${String(20 + i).padStart(2, "0")}`, night));
    const out = run(list, repeatPattern(list, stamps, [me], "2027-03-20", 8, 24));
    const nightsOn = (iso: string) => stampOn(out, stamps, me, iso);
    expect(nightsOn("2027-03-28")).toBe(night); // second cycle starts on spring-forward day
    expect(nightsOn("2027-03-31")).toBe(night);
    expect(nightsOn("2027-04-01")).toBeNull(); // days off stay empty
    expect(nightsOn("2027-04-05")).toBe(night); // third cycle
    expect(nightsOn("2027-04-13")).toBeNull(); // past the 24 days asked for
  });

  it("replaces what later days had and leaves unpainted cycle days alone", () => {
    let list = run([], paintDay([], [me], "2027-05-17", early));
    list = run(list, paintDay(list, [me], "2027-05-25", off)); // in the second cycle's empty slot
    list = run(list, paintDay(list, [me], "2027-05-24", off)); // where Early will be copied
    const out = run(list, repeatPattern(list, stamps, [me], "2027-05-17", 7, 14));
    expect(stampOn(out, stamps, me, "2027-05-24")).toBe(early);
    expect(stampOn(out, stamps, me, "2027-05-25")).toBe(off);
    expect(repeatPattern(out, stamps, [me], "2027-05-17", 7, 14)).toBeNull();
  });
});
