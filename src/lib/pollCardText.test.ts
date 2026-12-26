import { describe, expect, it } from "vitest";
import { pollResult } from "./domain/pollResult";
import { pickedLine, pollShareText, verdictLine } from "./pollCardText";

const p = (id: string, name: string) => ({ id, name });
const me = p("me", "Alex");
const result = (votes: string[][]) =>
  pollResult({ question: "Film?", confirmedOptionId: "o0", options: votes.map((v, i) => ({ id: `o${i}`, label: `F${i}`, votes: v })) })!;

describe("verdictLine", () => {
  it("says how the vote went", () => {
    expect(verdictLine(result([["a", "b", "c"], []]))).toBe("Unanimous · 3 of 3");
    expect(verdictLine(result([["a", "b", "c"], ["d", "e"]]))).toBe("By one vote · 3 to 2");
    expect(verdictLine(result([["a", "b"], ["c", "d"]]))).toBe("Tie, settled · 2 to 2");
    expect(verdictLine(result([[], []]))).toBe("Decided without a vote");
    expect(verdictLine(result([["a", "b", "c"], ["d"]]))).toBe("3 of 4 votes");
    expect(verdictLine(result([["a"], ["b", "c"]]))).toBe("1 of 3 votes"); // no tie, only the counts (WCW-251)
  });
});

describe("pickedLine", () => {
  it("puts you last, like people say it", () => {
    expect(pickedLine([p("s", "Sam"), me, p("m", "Mira")], "me")).toBe("Sam, Mira and you picked it.");
    expect(pickedLine([me], "me")).toBe("You picked it.");
    expect(pickedLine([p("s", "Sam")], "me")).toBe("Sam picked it.");
    expect(pickedLine([], "me")).toBe("");
  });
  it("counts big groups", () => {
    const many = ["A", "B", "C", "D"].map((n) => p(n, n));
    expect(pickedLine([me, ...many], "me")).toBe("You and 4 others picked it.");
    expect(pickedLine(many, "me")).toBe("4 people picked it.");
  });
  it("initials only: no name leaves the phone", () => {
    expect(pickedLine([p("s", "Sam Rivers"), p("m", "Mira")], "me", true)).toBe("SR and M picked it.");
  });
});

describe("pollShareText", () => {
  it("names the question and the winner, with a tagged link", () => {
    expect(pollShareText(" Film? ", "Dune")).toBe("Decided: Film? Dune. wecanwhen.app/?s=card");
  });
});
