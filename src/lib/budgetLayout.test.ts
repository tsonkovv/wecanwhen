import { describe, expect, it } from "vitest";
import { BUDGET_CARD_META, BUDGET_CARDS, BUDGET_LAYOUT, budgetCards, parseBudgetLayout } from "./budgetLayout";
import { hideCard, moveShown, showCard, visibleCards } from "./cardLayout";
import { DEFAULT_PREFS, parsePrefs, settingsChanged } from "./prefs";

describe("the cards on the Budget page (WCW-227)", () => {
  it("shows them all until someone arranges the page, each with a name and a hint", () => {
    expect(budgetCards(null)).toEqual(["lines", "goals", "months", "days", "people", "costs"]);
    for (const c of BUDGET_CARDS) expect(BUDGET_CARD_META[c].label && BUDGET_CARD_META[c].hint).toBeTruthy();
  });
  it("follows your order and leaves out what you took off", () => {
    const moved = moveShown(BUDGET_LAYOUT, visibleCards(BUDGET_LAYOUT), 5, 0);
    expect(budgetCards(moved)).toEqual(["costs", "lines", "goals", "months", "days", "people"]);
    const off = hideCard(moved, "days");
    expect(budgetCards(off)).toEqual(["costs", "lines", "goals", "months", "people"]);
    expect(budgetCards(showCard(off, "days"))).toEqual(["costs", "lines", "goals", "months", "people", "days"]);
  });
  it("may be left with nothing but the month", () => {
    expect(budgetCards({ order: [...BUDGET_CARDS], hidden: [...BUDGET_CARDS] })).toEqual([]);
  });
});

describe("a stored order", () => {
  it("is ignored when it is damaged", () => {
    for (const v of [null, undefined, 3, "x", [], {}, { order: "lines" }]) expect(parseBudgetLayout(v)).toBeNull();
  });
  it("drops what it doesn't know and repeats, and shows a card that is new since then", () => {
    const l = parseBudgetLayout({ order: ["people", "nope", "people", "costs"], hidden: ["costs", "zzz"] })!;
    expect(l).toEqual({ order: ["people", "costs", "lines", "goals", "months", "days"], hidden: ["costs"] });
    expect(budgetCards(l)).toEqual(["people", "lines", "goals", "months", "days"]);
  });
  it("lives in this device's settings, and counts as one", () => {
    expect(parsePrefs(JSON.stringify({ budgetLayout: { order: ["costs"], hidden: ["days"] } })).budgetLayout).toEqual({ order: ["costs", "lines", "goals", "months", "days", "people"], hidden: ["days"] });
    expect(parsePrefs(JSON.stringify({ budgetLayout: "costs" })).budgetLayout).toBeNull();
    expect(settingsChanged({ ...DEFAULT_PREFS, budgetLayout: BUDGET_LAYOUT })).toBe(true);
  });
});
