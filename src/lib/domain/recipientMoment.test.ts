// P0-1 recipient moment (BIG_PICTURE_FLOWS_PROPOSAL 2026-12-20 §4): creator status, extend, time-to-answer buckets.
import { describe, expect, it } from "vitest";
import { daysOf, extendTogether, spanDays, type Span, type Together } from "./together";
import { answerBucket, daysLeft, rememberSent, markAnswered, statusOf } from "./togetherSent";

const t: Together = { v: 1, week: "2026-12-21", people: [{ name: "Sam", free: Array.from({ length: 28 }, (_, i) => i === 2 || i === 4 * 3 + 2) }] };

describe("creator status card", () => {
  it("waiting, then answered, with days left", () => {
    let list = rememberSent([], t, "code", 0);
    const s = statusOf(list, 3_600_000 * 5, "2026-12-22")!;
    expect(s).toMatchObject({ state: "waiting", hours: 5, nudge: false, daysLeft: 5, canExtend: false });
    list = markAnswered(list, { ...t, people: [...t.people, { name: "Kim", free: t.people[0].free }] }, "answered", 10);
    expect(statusOf(list, 20, "2026-12-26")).toMatchObject({ state: "answered", daysLeft: 1, canExtend: true });
    expect(statusOf(list, 20, "2026-12-28")).toBeNull();
  });
  it("follows the last marked time that is still ahead, not the last day of the range (WCW-251)", () => {
    const DAY = 86_400_000;
    const list = rememberSent([], t, "code", 0);
    // Something is ahead until Thursday 24 December: that is how long it works.
    expect(statusOf(list, 25 * 3_600_000, "2026-12-22", () => "2026-12-24")).toMatchObject({ passed: false, until: "2026-12-24", daysLeft: 2, nudge: true, canExtend: false });
    // Everything in it is over: nothing to nudge about, and no other week of the same link.
    expect(statusOf(list, 4 * DAY, "2026-12-26", () => null)).toMatchObject({ passed: true, nudge: false, canExtend: false });
    // The night after its last day runs past midnight: still tonight, not "yesterday".
    expect(statusOf(list, 4 * DAY, "2026-12-25", () => "2026-12-24")).toMatchObject({ passed: false, daysLeft: 0 });
    // A link that still has times ahead goes before a newer one that has none.
    const two = rememberSent(list, { ...t, people: [{ name: "Sam", free: t.people[0].free.map((_, i) => i === 0) }] }, "newer", 10);
    expect(statusOf(two, DAY, "2026-12-22", (s) => (s.code === "newer" ? null : s.until))!.link.code).toBe("code");
    expect(statusOf(two, DAY, "2026-12-22", () => null)!.link.code).toBe("newer");
  });
  it("counts days left on the calendar", () => {
    expect(daysLeft("2026-12-27", "2026-12-27")).toBe(0);
    expect(daysLeft("2026-03-28", "2026-03-30")).toBe(2);
  });
});

describe("extend a link", () => {
  it("starts from the given day and keeps the sender's times by weekday", () => {
    const next = extendTogether({ ...t, people: [...t.people, { name: "Kim", free: t.people[0].free }], ideas: ["Dinner"] }, "2026-12-26");
    expect(next.week).toBe("2026-12-26");
    expect(next.people.map((p) => p.name)).toEqual(["Sam"]);
    expect(next.ideas).toEqual(["Dinner"]);
    const days = daysOf(next);
    // Mon 21 Dec evening (block 2) and Thu 24 Dec evening (block 14) → Mon 28 and Thu 31 in the new link.
    const freeDays = days.filter((_, i) => next.people[0].free[i * 4 + 2]);
    expect(freeDays).toEqual(["2026-12-28", "2026-12-31"]);
  });
  it("whoever compares the next week is its sender, with their own times (WCW-248)", () => {
    const kim = { name: "Kim", free: Array.from({ length: 28 }, (_, i) => i === 0), votes: [true] };
    const both = { ...t, people: [...t.people, kim], ideas: ["Dinner"] };
    const next = extendTogether(both, "2026-12-28", kim);
    expect(next.people.map((p) => [p.name, p.free.indexOf(true), p.free.filter(Boolean).length])).toEqual([["Kim", 0, 1]]);
    // Somebody who only looked: the days and ideas, nobody's times.
    expect(extendTogether(both, "2026-12-28", null)).toMatchObject({ week: "2026-12-28", people: [], ideas: ["Dinner"] });
  });
});

// WCW-251: each week or weekend carries over to the matching one, never one into another.
describe("later days for two weeks and weekends", () => {
  const E = 2;
  const link = (week: string, span: Span, marked: string[]): Together => {
    const days = spanDays(week, span);
    return { v: 1, week, span, people: [{ name: "Ana", free: days.flatMap((d) => [0, 1, 2, 3].map((k) => k === E && marked.includes(d))) }] };
  };
  const marked = (x: Together) => daysOf(x).filter((_, i) => x.people[0].free[i * 4 + E]);

  it("two weeks: the second week stays the second", () => {
    const old = link("2026-12-26", "fortnight", ["2026-12-26", "2026-12-28", "2027-01-05", "2027-01-06"]);
    expect(marked(extendTogether(old, "2027-01-09"))).toEqual(["2027-01-09", "2027-01-11", "2027-01-19", "2027-01-20"]);
    // "Keep it going another week" on the day before its last.
    expect(marked(extendTogether(old, "2027-01-07"))).toEqual(["2027-01-09", "2027-01-11", "2027-01-19", "2027-01-20"]);
  });
  it("weekends: the third Saturday goes to the third Saturday, one Sunday to one Sunday", () => {
    expect(marked(extendTogether(link("2026-12-26", "weekends", ["2027-01-09"]), "2027-01-18"))).toEqual(["2027-02-06"]);
    expect(marked(extendTogether(link("2026-12-26", "weekends", ["2026-12-27"]), "2027-01-18"))).toEqual(["2027-01-24"]);
    // From a Wednesday, and from a Sunday (its first Saturday comes after it).
    expect(marked(extendTogether(link("2026-12-16", "weekends", ["2026-12-19", "2027-01-03"]), "2027-01-11"))).toEqual(["2027-01-16", "2027-01-31"]);
    expect(marked(extendTogether(link("2026-12-20", "weekends", ["2026-12-20", "2026-12-26"]), "2027-01-17"))).toEqual(["2027-01-17", "2027-01-23"]);
  });
  it("a day that is in both keeps its own times", () => {
    // Free on New Year's Eve, not on Thursday 7 January.
    expect(marked(extendTogether(link("2026-12-26", "fortnight", ["2026-12-31"]), "2027-01-07"))).toEqual(["2027-01-14"]);
    expect(marked(extendTogether(link("2026-12-26", "fortnight", ["2027-01-07"]), "2027-01-07"))).toEqual(["2027-01-07"]);
  });
  it("one week, as before", () => {
    expect(marked(extendTogether(link("2026-12-26", "week", ["2026-12-26", "2026-12-30"]), "2027-01-02"))).toEqual(["2027-01-02", "2027-01-06"]);
  });
});

describe("time to answer", () => {
  it("only a bucket is counted", () => {
    expect([5_000, 20_000, 45_000, 90_000].map(answerBucket)).toEqual(["answer_fast", "answer_under_30s", "answer_under_60s", "answer_slow"]);
  });
});
