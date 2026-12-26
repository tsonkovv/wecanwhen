import { describe, expect, it } from "vitest";
import { initialsOf, pollResult, tallyGroups } from "./pollResult";

const poll = (votes: string[][], confirmed = 0) => ({
  question: "Where should we eat?",
  confirmedOptionId: confirmed >= 0 ? `o${confirmed}` : undefined,
  options: votes.map((v, i) => ({ id: `o${i}`, label: `Answer ${i}`, votes: v })),
});

describe("pollResult", () => {
  it("is null while the poll is open or its winner is gone", () => {
    expect(pollResult(poll([["a"], ["b"]], -1))).toBeNull();
    expect(pollResult({ ...poll([["a"]]), confirmedOptionId: "gone" })).toBeNull();
  });
  it("puts the winner first, then by votes, then in the poll's own order", () => {
    const r = pollResult(poll([["a"], ["b", "c", "d"], ["e", "f"], ["g", "h"]], 2))!;
    expect(r.rows.map((x) => x.id)).toEqual(["o2", "o1", "o3", "o0"]);
    expect(r.winner.isWinner).toBe(true);
    expect(r.score).toEqual([2, 3]);
  });
  it("keeps at most maxRows and counts the rest", () => {
    const r = pollResult(poll([["a"], [], [], [], [], []]), 4)!;
    expect(r.rows).toHaveLength(4);
    expect(r.more).toBe(2);
  });
  it("names the verdict", () => {
    expect(pollResult(poll([["a", "b", "c"], []]))!.verdict).toBe("unanimous");
    expect(pollResult(poll([["a", "b", "c"], ["d", "e"]]))!.verdict).toBe("close");
    expect(pollResult(poll([["a", "b"], ["c", "d"]]))!.verdict).toBe("tie");
    expect(pollResult(poll([["a"], ["b"], ["c"]]))!.verdict).toBe("tie");
    expect(pollResult(poll([["a"], ["b", "c"]]))!.verdict).toBe("behind"); // a vote that came in after it was closed: no tie (WCW-251)
    expect(pollResult(poll([[], []]))!.verdict).toBe("picked");
    expect(pollResult(poll([["a", "b", "c"], ["d"]]))!.verdict).toBe("clear");
    expect(pollResult(poll([["a", "b", "c"], ["a"]]))!.verdict).toBe("unanimous"); // everyone who voted is on it, some ticked more
    expect(pollResult(poll([["a"], []]))!.verdict).toBe("clear"); // one voter is not "unanimous"
  });
  it("counts a person once however many answers they ticked", () => {
    const r = pollResult(poll([["a", "b"], ["a"], ["c"]]))!;
    expect(r.voters).toBe(3);
    expect(r.pickedBy).toEqual(["a", "b"]);
  });
  it("carries a date poll's winning time", () => {
    const r = pollResult({ question: "Dinner?", confirmedOptionId: "x", options: [{ id: "x", label: "Fri 19:00", votes: [], start: 10, end: 20 }] })!;
    expect([r.start, r.end]).toEqual([10, 20]);
  });
  it("does not change the poll it was given", () => {
    const p = poll([["a"], ["b", "c"]], 0);
    const before = JSON.stringify(p);
    pollResult(p)!.rows[0].voters.push("z");
    expect(JSON.stringify(p)).toBe(before);
  });
});

describe("tallyGroups", () => {
  it("groups by five, like on paper", () => {
    expect(tallyGroups(0)).toEqual([]);
    expect(tallyGroups(3)).toEqual([3]);
    expect(tallyGroups(5)).toEqual([5]);
    expect(tallyGroups(12)).toEqual([5, 5, 2]);
  });
  it("gives up past the limit so the card writes the number", () => {
    expect(tallyGroups(15)).toEqual([5, 5, 5]);
    expect(tallyGroups(16)).toBeNull();
  });
});

describe("initialsOf", () => {
  it("first and last initial", () => {
    expect(initialsOf("Ana Maria Lopez")).toBe("AL");
    expect(initialsOf("sam")).toBe("S");
    expect(initialsOf("  ")).toBe("?");
    expect(initialsOf("Šárka Nováková")).toBe("ŠN");
  });
});
