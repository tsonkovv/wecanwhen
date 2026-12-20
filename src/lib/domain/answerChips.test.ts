import { describe, expect, it } from "vitest";
import { chipBlocks, chipsFor, draftKey, dropDraft, freeFrom, hasProgress, putDraft, readDrafts, DRAFT_TTL_MS, MAX_DRAFTS, type AnswerDraft } from "./answerChips";
import { spanDays } from "./together";

// 2026-12-21 is a Monday.
const week = spanDays("2026-12-21");
const draft = (link: string, at = 1000, extra: Partial<AnswerDraft> = {}): AnswerDraft => ({ link, name: "Sam", chips: ["evenings"], taps: [], votes: [], added: [], at, ...extra });

describe("answer chips", () => {
  it("evenings is the evening block of every day", () => {
    expect(chipBlocks(week, "evenings")).toEqual([2, 6, 10, 14, 18, 22, 26]);
  });
  it("the weekend is Fri evening plus Sat and Sun daytime and evening", () => {
    expect(chipBlocks(week, "weekend")).toEqual([18, 20, 21, 22, 24, 25, 26]);
  });
  it("late nights is the block after midnight", () => {
    expect(chipBlocks(week, "late")).toEqual([3, 7, 11, 15, 19, 23, 27]);
  });
  it("a weekends-only link offers no weekend chip", () => {
    const days = spanDays("2026-12-21", "weekends");
    expect(chipsFor(days)).not.toContain("weekend");
    expect(chipsFor(week)).toContain("weekend");
  });
  it("chips add to exact taps, never take them away", () => {
    const taps = Array(28).fill(false);
    taps[0] = true;
    const free = freeFrom(week, ["late"], taps);
    expect(free[0]).toBe(true);
    expect(free[3]).toBe(true);
    expect(free.filter(Boolean)).toHaveLength(8);
  });
});

describe("answer drafts", () => {
  it("keys a link by first day, span and sender, whatever was added since", () => {
    expect(draftKey({ week: "2026-12-21", people: [{ name: "Alex" }, { name: "Sam" }] })).toBe("2026-12-21|week|alex");
  });
  it("puts the newest first, replaces the same link, keeps a few", () => {
    let list: AnswerDraft[] = [];
    for (let i = 0; i < MAX_DRAFTS + 2; i++) list = putDraft(list, draft(`l${i}`, i));
    expect(list).toHaveLength(MAX_DRAFTS);
    expect(list[0].link).toBe(`l${MAX_DRAFTS + 1}`);
    list = putDraft(list, draft("l3", 99));
    expect(list.filter((d) => d.link === "l3")).toHaveLength(1);
    expect(list[0].at).toBe(99);
  });
  it("an empty draft removes the stored one", () => {
    const list = putDraft([draft("a")], draft("a", 2, { chips: [] }));
    expect(list).toEqual([]);
    expect(hasProgress(draft("a", 1, { chips: [], taps: [false, true] }))).toBe(true);
  });
  it("reads only well-formed, recent drafts", () => {
    const raw = JSON.stringify([draft("a", 10), { link: 3 }, draft("old", 0), { ...draft("b", 10), chips: ["evenings", "nope"] }]);
    const list = readDrafts(raw, DRAFT_TTL_MS + 5);
    expect(list.map((d) => d.link)).toEqual(["a", "b"]);
    expect(list[1].chips).toEqual(["evenings"]);
    expect(readDrafts("not json", 0)).toEqual([]);
  });
  it("drops a sent draft", () => {
    expect(dropDraft([draft("a"), draft("b")], "a").map((d) => d.link)).toEqual(["b"]);
  });
});
