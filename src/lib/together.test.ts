// WCW-032: a Free Together week at the wall clock, incl. clock-change nights.
import { afterEach, describe, expect, it } from "vitest";
import { atLocal } from "./dates";
import { emptyWeek, spanDays, type Person, type Together } from "./domain/together";
import { blockRange, namesLine, personIntervals, windowLabel } from "./together";
import { isNightShift } from "./domain/recovery";
import { localHour } from "./plan";

const H = 3_600_000;
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => { process.env.TZ = ORIGINAL_TZ; });
const run = <T>(tz: string, fn: () => T) => { process.env.TZ = tz; return fn(); };
const person = (name: string, blocks: number[]): Person => {
  const free = emptyWeek();
  blocks.forEach((i) => (free[i] = true));
  return { name, free };
};

describe.each(["Europe/Prague", "America/New_York", "UTC"])("blocks at the wall clock (%s)", (tz) => {
  it("maps the four parts of a day, the late night running into the next day", () => run(tz, () => {
    const w = "2027-05-10";
    expect(blockRange(spanDays(w), 0)).toEqual({ start: atLocal(w, "06:00"), end: atLocal(w, "12:00") });
    expect(blockRange(spanDays(w), 2)).toEqual({ start: atLocal(w, "18:00"), end: atLocal("2027-05-11", "00:00") });
    expect(blockRange(spanDays(w), 3)).toEqual({ start: atLocal("2027-05-11", "00:00"), end: atLocal("2027-05-11", "06:00") });
    expect(blockRange(spanDays(w), 27)).toEqual({ start: atLocal("2027-05-17", "00:00"), end: atLocal("2027-05-17", "06:00") });
  }));

  it("turns a week into merged free and busy runs covering 06:00 day 1 to 06:00 day 8", () => run(tz, () => {
    const w = "2027-05-10";
    const ivs = personIntervals(spanDays(w), person("A", [2, 3, 4]));
    expect(ivs.slice(0, 3).map((i) => i.status)).toEqual(["busy", "free", "busy"]);
    expect(ivs[1]).toMatchObject({ start: atLocal(w, "18:00"), end: atLocal("2027-05-11", "12:00") });
    expect(ivs[0].start).toBe(atLocal(w, "06:00"));
    expect(ivs[ivs.length - 1].end).toBe(atLocal("2027-05-17", "06:00"));
    // back to back, nothing lost
    for (let i = 1; i < ivs.length; i++) expect(ivs[i].start).toBe(ivs[i - 1].end);
  }));

  it("an unmarked late night is sleep: never one stretch that reads as a night shift (fix batch 2026-12-20)", () => run(tz, () => {
    const w = "2027-05-10";
    // Free Mon, Wed and Sat evenings, nothing else: every evening follows a busy day and night.
    const ivs = personIntervals(spanDays(w), person("A", [2, 10, 22]));
    expect(ivs.filter((i) => isNightShift(i, localHour))).toEqual([]);
    expect(ivs.filter((i) => i.status === "free").map((i) => i.start)).toEqual(["2027-05-10", "2027-05-12", "2027-05-15"].map((d) => atLocal(d, "18:00")));
    // Free evening and the next morning, the night between unmarked: that morning is not "sleep after a shift" either.
    expect(personIntervals(spanDays(w), person("B", [2, 4])).filter((i) => isNightShift(i, localHour))).toEqual([]);
  }));
});

describe("clock-change nights", () => {
  it("a late night on spring-forward night in Prague is 5 real hours", () => run("Europe/Prague", () => {
    // 2027-03-28 02:00 → 03:00; the late night after Sat 27 March
    const r = blockRange(spanDays("2027-03-21"), 6 * 4 + 3);
    expect((r.end - r.start) / H).toBe(5);
  }));
  it("a late night on fall-back night in New York is 7 real hours", () => run("America/New_York", () => {
    // 2027-11-07 02:00 → 01:00; the late night after Sat 6 November
    const r = blockRange(spanDays("2027-11-01"), 5 * 4 + 3);
    expect((r.end - r.start) / H).toBe(7);
  }));
});

describe("labels", () => {
  it("names windows by day and part", () => run("UTC", () => {
    const w = "2027-05-10"; // Monday
    expect(windowLabel(spanDays(w), { first: 2, last: 2, blocks: 1 })).toBe("Mon evening");
    expect(windowLabel(spanDays(w), { first: 2, last: 3, blocks: 2 })).toBe("Mon evening → night");
    expect(windowLabel(spanDays(w), { first: 3, last: 4, blocks: 2 })).toBe("Mon night → Tue morning");
  }));
  it("joins names for the card", () => {
    const t = (n: number): Together => ({ v: 1, week: "2027-05-10", people: Array.from({ length: n }, (_, i) => person(["Alex", "Sam", "Robin", "Kim", "Jo"][i], [])) });
    expect(namesLine(t(2))).toBe("Alex & Sam");
    expect(namesLine(t(3))).toBe("Alex, Sam & Robin");
    expect(namesLine(t(5))).toBe("Alex, Sam + 3");
    expect(namesLine(t(2), true)).toBe("A. & S.");
  });
});
