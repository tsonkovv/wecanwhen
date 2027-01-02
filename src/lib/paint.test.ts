// WCW-056: paint shifts. Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { addMonths, bandsOn, cleanStamps, liftStamp, monthGrid, paintDay, repeatPattern, daysReplaced, stampHours, stampOn, stampsOn, STARTER_STAMPS, type Stamp } from "./paint";
import { savedCycle } from "./rota";
import type { AvailabilityEntry } from "./store";

const night: Stamp = { id: "n", name: "Night", status: "busy", from: "22:00", to: "06:00", hue: "blue" };
const early: Stamp = { id: "e", name: "Early", status: "busy", from: "06:00", to: "14:00", hue: "yellow" };
const off: Stamp = { id: "o", name: "Off", status: "free", from: "08:00", to: "22:00", hue: "green" };
const late: Stamp = { id: "l", name: "Late", status: "busy", from: "14:00", to: "22:00", hue: "orange" };
const gym: Stamp = { id: "g", name: "Gym", status: "busy", from: "20:00", to: "22:00", hue: "pink" };
const stamps = [night, early, off, late, gym];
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

describe("repeating by hand with a rota saved (WCW-252)", () => {
  const rota = { kind: "cycle" as const, start: "2027-05-17", days: [["e"], ["e"], [], ["o"]], filledTo: "2027-06-20" };
  const painted = (days: string[]) => days.flatMap((d, i) => (rota.days[i % 4].length ? run([], paintDay([], [me], d, rota.days[i % 4][0] === "e" ? early : off)) : []).map((a) => ({ ...a, id: `${d}` })));
  const days = Array.from({ length: 16 }, (_, i) => `2027-05-${17 + i}`).filter((d) => d <= "2027-05-31");

  it("starts from its own days, at the cycle that is running", () => {
    expect(savedCycle(rota, stamps, "2027-05-17")).toEqual({ start: "2027-05-17", days: [[early], [early], [], [off]] });
    expect(savedCycle(rota, stamps, "2027-05-27")?.start).toBe("2027-05-25");
    expect(savedCycle({ ...rota, start: "2027-06-01" }, stamps, "2027-05-27")?.start).toBe("2027-06-01");
    // Its buttons are gone, or it is one of the common rotas: the painted days again.
    expect(savedCycle(rota, [night], "2027-05-17")).toBeNull();
    expect(savedCycle({ kind: "preset", id: "pitman", start: "2027-05-17", offFree: true, afterFree: true, filledTo: "2027-06-20" }, stamps, "2027-05-17")).toBeNull();
  });

  it("a swapped day isn't copied, stays where it is, and later days that differ are counted before they are replaced", () => {
    let list = painted(days);
    // Swapped in this cycle and in the next one.
    for (const d of ["2027-05-18", "2027-05-21"]) list = run(list, paintDay(list, [me], d, late));
    const saved = savedCycle(rota, stamps, "2027-05-17")!;
    const step = repeatPattern(list, stamps, [me], saved.start, 4, 12, saved.days);
    expect(daysReplaced(step)).toBe(1);
    const out = run(list, step);
    expect(["2027-05-18", "2027-05-21", "2027-05-22"].map((d) => (stampOn(out, stamps, me, d) as Stamp).id)).toEqual(["l", "e", "e"]);
    // Without it, the swap went into every cycle after it.
    expect(daysReplaced(repeatPattern(list, stamps, [me], "2027-05-17", 4, 12))).toBe(3);
    expect(daysReplaced(null)).toBe(0);
  });
});

describe("stacking (several things on one day)", () => {
  it("a shift takes the place of one close to it, and says so; short things and a night after an early stay (WCW-252)", () => {
    const vet: AvailabilityEntry = { id: "vet", spaceId: "s", memberId: "me", status: "busy", ...intervalFrom("2027-05-17", "15:00", "16:30") };
    const list = run([vet], paintDay([vet], [me], "2027-05-17", early));
    expect(list).toHaveLength(2);
    const swap = paintDay(list, [me], "2027-05-17", { ...late, from: "16:30", to: "22:30" })!;
    expect(swap.beside!.map(show)).toEqual(["s 2027-05-17 06:00-2027-05-17 14:00 busy"]);
    expect(run(list, swap).map(show)).toEqual(["s 2027-05-17 15:00-2027-05-17 16:30 busy", "s 2027-05-17 16:30-2027-05-17 22:30 busy"]);
    // Early, and the same evening the first Night: eight hours between them, a day with two shifts.
    const both = paintDay(list, [me], "2027-05-17", night)!;
    expect([both.remove, both.beside]).toEqual([[], []]);
    // Hours that overlap are no swap to ask about: only one of them can be true.
    expect(paintDay(list, [me], "2027-05-17", { ...early, from: "08:00", to: "16:00" })!.beside).toEqual([]);
  });

  it("adds beside what doesn't clash, and a busy thing inside a free day stacks", () => {
    let list = run([], paintDay([], [me], "2027-05-17", early));
    list = run(list, paintDay(list, [me], "2027-05-17", gym));
    expect(stampsOn(list, stamps, me, "2027-05-17").stamps).toEqual([early, gym]);
    let day2 = run([], paintDay([], [me], "2027-05-18", off));
    day2 = run(day2, paintDay(day2, [me], "2027-05-18", gym));
    expect(stampsOn(day2, stamps, me, "2027-05-18").stamps).toEqual([off, gym]);
  });

  it("replaces what it clashes with in time", () => {
    let list = run([], paintDay([], [me], "2027-05-17", late));
    list = run(list, paintDay(list, [me], "2027-05-17", gym));
    expect(stampsOn(list, stamps, me, "2027-05-17").stamps).toEqual([gym]);
    list = run(list, paintDay(list, [me], "2027-05-17", off));
    expect(stampsOn(list, stamps, me, "2027-05-17").stamps).toEqual([off]);
  });

  it("lifts one stamp and leaves the rest; erase clears the day", () => {
    let list = run([], paintDay([], both, "2027-05-17", off));
    list = run(list, paintDay(list, both, "2027-05-17", gym));
    list = run(list, liftStamp(list, both, "2027-05-17", gym));
    expect(list.map(show)).toEqual(["s 2027-05-17 08:00-2027-05-17 22:00 free", "t 2027-05-17 08:00-2027-05-17 22:00 free"]);
    expect(liftStamp(list, both, "2027-05-17", gym)).toBeNull();
    expect(run(list, paintDay(list, both, "2027-05-17", null))).toEqual([]);
  });

  it("places things in the cell by time of day, 06:00 at the top, the night at the bottom", () => {
    let list = run([], paintDay([], [me], "2027-05-17", off));
    list = run(list, paintDay(list, [me], "2027-05-17", gym));
    list = run(list, paintDay(list, [me], "2027-05-17", night));
    const b = bandsOn(list, stamps, me, "2027-05-17").map((x) => [x.hue, +x.top.toFixed(3), +x.height.toFixed(3)]);
    // Free first so busy draws over it.
    expect(b).toEqual([["green", 0.083, 0.583], ["pink", 0.583, 0.083], ["blue", 0.667, 0.333]]);
  });

  it("repeats a day with two things on it", () => {
    let list = run([], paintDay([], [me], "2027-05-17", off));
    list = run(list, paintDay(list, [me], "2027-05-17", gym));
    list = run(list, repeatPattern(list, stamps, [me], "2027-05-17", 1, 3));
    for (const d of ["2027-05-18", "2027-05-19"]) expect(stampsOn(list, stamps, me, d).stamps).toEqual([off, gym]);
    expect(repeatPattern(list, stamps, [me], "2027-05-17", 1, 3)).toBeNull();
  });
});

describe("names in Pro spaces", () => {
  it("writes the button's name only where the space is Pro, and someone else's names show as labels", () => {
    const pro = { spaceId: "p", memberId: "me", label: true };
    const out = run([], paintDay([], [me, pro], "2027-05-17", gym));
    expect(out.map((a) => [a.spaceId, a.label])).toEqual([["s", undefined], ["p", "Gym"]]);
    const theirs = out.map((a) => ({ ...a, memberId: "jo" }));
    expect(stampsOn(theirs, [], { spaceId: "p", memberId: "jo" }, "2027-05-17").labels).toEqual(["Gym"]);
  });
});
