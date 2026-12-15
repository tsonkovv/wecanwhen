import { describe, expect, it } from "vitest";
import { asksForDate, optionIdeas, questionIdeas, STARTER_QUESTIONS } from "./pollIdeas";

describe("questionIdeas", () => {
  it("offers starters when the space never asked anything", () => {
    expect(questionIdeas([])).toEqual(STARTER_QUESTIONS);
  });
  it("puts the space's recent questions first, without repeats", () => {
    const past = [
      { question: "Who brings the cake?", options: [], createdAt: 1 },
      { question: "Where should we eat?", options: [], createdAt: 3 },
      { question: "who brings the cake? ", options: [], createdAt: 0 },
    ];
    expect(questionIdeas(past)).toEqual(["Where should we eat?", "Who brings the cake?", "What should we watch?"]);
  });
});

describe("optionIdeas", () => {
  it("gives nothing until there is a question", () => {
    expect(optionIdeas("  ", [], [])).toEqual([]);
  });
  it("uses the topic of the question", () => {
    expect(optionIdeas("Dinner tonight?", [], [])).toContain("Pizza");
    expect(optionIdeas("Which movie?", [], [])).toContain("Comedy");
  });
  it("brings back what an earlier poll on the same thing offered, first", () => {
    const past = [{ question: "Where should we eat on Friday?", options: ["Luigi’s", "Noodle bar"], createdAt: 5 }];
    expect(optionIdeas("Where to eat tonight?", past, []).slice(0, 2)).toEqual(["Luigi’s", "Noodle bar"]);
  });
  it("leaves out what is already typed, whatever the case", () => {
    expect(optionIdeas("Dinner?", [], ["pizza", "Sushi"])).not.toContain("Pizza");
    expect(optionIdeas("Dinner?", [], ["pizza", "Sushi"])).not.toContain("Sushi");
  });
  it("caps the list", () => {
    expect(optionIdeas("Dinner?", [], [], 2)).toHaveLength(2);
  });
});

describe("asksForDate", () => {
  it("spots date questions", () => {
    expect(asksForDate("When are we free?")).toBe(true);
    expect(asksForDate("Which day works for the party?")).toBe(true);
    expect(asksForDate("Where should we eat?")).toBe(false);
  });
});
