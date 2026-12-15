import { describe, expect, it } from "vitest";
import { needsDecision, nudgeText, pollState, type LoopPoll } from "./pollLoop";

const poll = (votes: string[][], deadline?: string, confirmedOptionId?: string): LoopPoll => ({
  question: "Weekend dinner?",
  deadline,
  confirmedOptionId,
  options: votes.map((v, i) => ({ id: `o${i}`, label: `Option ${i}`, votes: v })),
});

describe("pollState", () => {
  it("finds one clear winner and who hasn't voted", () => {
    const st = pollState(poll([["me", "a"], ["b"], []]), ["me", "a", "b", "c"], "2026-12-15");
    expect(st.winner).toBe("o0");
    expect(st.leaders).toEqual(["o0"]);
    expect(st.notVoted).toEqual(["c"]);
    expect(st.total).toBe(3);
  });
  it("a tie has leaders but no winner", () => {
    const st = pollState(poll([["a"], ["b"]]), ["a", "b"], "2026-12-15");
    expect(st.leaders).toEqual(["o0", "o1"]);
    expect(st.winner).toBeUndefined();
  });
  it("no votes: no leader, no winner", () => {
    const st = pollState(poll([[], []]), ["a"], "2026-12-15");
    expect(st.leaders).toEqual([]);
    expect(st.winner).toBeUndefined();
    expect(st.notVoted).toEqual(["a"]);
  });
  it("a voter on two options counts once as voted", () => {
    expect(pollState(poll([["a"], ["a"]]), ["a", "b"], "2026-12-15").notVoted).toEqual(["b"]);
  });
  it("closes the day after the closing date", () => {
    expect(pollState(poll([[]], "2026-12-15"), [], "2026-12-15").closed).toBe(false);
    expect(pollState(poll([[]], "2026-12-14"), [], "2026-12-15").closed).toBe(true);
    expect(pollState(poll([[]]), [], "2026-12-15").closed).toBe(false);
  });
});

describe("needsDecision", () => {
  it("only for past-deadline polls not yet confirmed", () => {
    expect(needsDecision(poll([[]], "2026-12-14"), "2026-12-15")).toBe(true);
    expect(needsDecision(poll([[]], "2026-12-14", "o0"), "2026-12-15")).toBe(false);
    expect(needsDecision(poll([[]], "2026-12-15"), "2026-12-15")).toBe(false);
    expect(needsDecision(poll([[]]), "2026-12-15")).toBe(false);
  });
});

describe("nudgeText", () => {
  it("names people naturally", () => {
    expect(nudgeText("Dinner?", ["Mia"])).toBe("Mia, still need your vote on “Dinner?”. Open WeCanWhen to vote.");
    expect(nudgeText("Dinner?", ["Mia", "Sam", "Alex"], "Thu 18 Dec")).toBe(
      "Mia, Sam and Alex, still need your vote on “Dinner?”. Voting closes Thu 18 Dec. Open WeCanWhen to vote.",
    );
  });
  it("reads well with no names and a past date", () => {
    expect(nudgeText("  Dinner\n out? ", [], "Mon 15 Dec", true)).toBe(
      "Still need your vote on “Dinner out?”. Voting was meant to close Mon 15 Dec: last chance. Open WeCanWhen to vote.",
    );
  });
});
