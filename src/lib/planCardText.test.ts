import { describe, expect, it } from "vitest";
import { cardPeople, shareText, whoLine } from "./planCardText";

const p = (id: string, name: string) => ({ id, name });
const me = p("me", "Alex");

describe("whoLine", () => {
  it("puts you last, like people say it", () => {
    expect(whoLine([me, p("m", "Mia")], "me")).toBe("Mia and you are in.");
    expect(whoLine([p("m", "Mia"), me, p("s", "Sam")], "me")).toBe("Mia, Sam and you are in.");
  });
  it("works without you, and for one person", () => {
    expect(whoLine([p("m", "Mia")], "me")).toBe("Mia is in.");
    expect(whoLine([p("m", "Mia"), p("s", "Sam")], "me")).toBe("Mia and Sam are in.");
  });
  it("counts big groups instead of a wall of names", () => {
    const many = ["A", "B", "C", "D", "E"].map((n) => p(n, n));
    expect(whoLine([me, ...many], "me")).toBe("You and 5 others are in.");
    expect(whoLine(many, "me")).toBe("5 people are in.");
  });
  it("only you: asks who's coming; nobody: says nothing", () => {
    expect(whoLine([me], "me")).toBe("Pencilled in. Who’s coming?");
    expect(whoLine([], "me")).toBe("");
  });
});

describe("cardPeople", () => {
  const members = [me, p("m", "Mia"), p("s", "Sam")];
  it("everyone before anyone answers", () => {
    expect(cardPeople(members, undefined)).toEqual(members);
  });
  it("only the people going once answers come in", () => {
    expect(cardPeople(members, { me: "going", m: "no", s: "maybe" })).toEqual([me]);
  });
});

it("shareText", () => {
  expect(shareText("Dinner at Noor’s", "Sat 19 Dec, 19:00")).toBe("It’s a plan: Dinner at Noor’s, Sat 19 Dec, 19:00. wecanwhen.app/?s=plan");
});
