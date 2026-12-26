// P0-1 recipient moment (BIG_PICTURE_FLOWS_PROPOSAL 2026-12-20 §4): creator status, extend, time-to-answer buckets.
import { describe, expect, it } from "vitest";
import { daysOf, extendTogether, type Together } from "./together";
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

describe("time to answer", () => {
  it("only a bucket is counted", () => {
    expect([5_000, 20_000, 45_000, 90_000].map(answerBucket)).toEqual(["answer_fast", "answer_under_30s", "answer_under_60s", "answer_slow"]);
  });
});
