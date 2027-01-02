// WeCanEat (WCW-212): amounts, one line per ingredient, estimates and gates. Fictional data.
import { describe, expect, it } from "vitest";
import { canPlanMeal, canSaveOwnMeal, MEAL_COUNT_ON, MEAL_LIMIT_ON, MEALS, mealsOn } from "./mealFlag";
import { costEstimate, defaultPortions, dinnerSlot, DISHES, FOODS, kcalEstimate, listSteps, portionWeights, qtyText, readIngredients, readQty, setPortion, shoppingLines, unlisted, writeIngredients, type Ingredient, type Meal } from "./meals";
import { MEAL_EVENTS, scrubEvent } from "./posthog";

const dish = (id: string) => DISHES.find((d) => d.id === id)!;
let n = 0;
const meal = (over: Partial<Meal> = {}): Meal => ({ id: `m${++n}`, spaceId: "s", date: "2026-12-22", title: "Dinner", portions: defaultPortions(["me", "p"]), ingredients: [], listed: 0, createdAt: 0, ...over });
const name = (i: Ingredient) => i.name;

describe("switches", () => {
  it("is off unless the build says beta, and the limit and counting wait for a yes", () => {
    expect([undefined, "", "off", "on", "true"].map((x) => mealsOn(x ?? ""))).toEqual([false, false, false, false, false]);
    expect(mealsOn(" Beta ")).toBe(true);
    expect([MEALS, MEAL_LIMIT_ON, MEAL_COUNT_ON]).toEqual([false, false, false]);
  });
  it("the Free limit, once on: three a week, Pro has none; while off, nobody is stopped", () => {
    expect(canPlanMeal(99, false)).toEqual({ allowed: true });
    expect(canPlanMeal(2, false, true).allowed).toBe(true);
    expect(canPlanMeal(3, false, true)).toEqual({ allowed: false, reason: "week_full" });
    expect(canPlanMeal(30, true, true).allowed).toBe(true);
    expect([canSaveOwnMeal(false), canSaveOwnMeal(true, true)].every((g) => g.allowed)).toBe(true);
    expect(canSaveOwnMeal(false, true).allowed).toBe(false);
  });
  it("no meal event leaves the browser while counting is off", () => {
    for (const event of MEAL_EVENTS) expect(scrubEvent({ event, properties: {} }, "app")).toBeNull();
  });
});

describe("dinner time", () => {
  const H = 3_600_000;
  it("takes the evening part of the first confirmed window of an hour or more", () => {
    const w = (start: number, end: number, kind = "confirmed") => ({ start: start * H, end: end * H, kind });
    expect(dinnerSlot([w(12, 20)], 17 * H, 22 * H)).toEqual({ start: 17 * H, end: 20 * H });
    expect(dinnerSlot([w(12, 17.5), w(19, 23)], 17 * H, 22 * H)).toEqual({ start: 19 * H, end: 22 * H });
    expect(dinnerSlot([w(17, 22, "possible")], 17 * H, 22 * H)).toBeNull();
    expect(dinnerSlot([w(8, 12)], 17 * H, 22 * H)).toBeNull();
  });
});

describe("shopping list", () => {
  it("adds one ingredient across meals into one line, rounded up, staples left out", () => {
    const lines = shoppingLines([meal({ title: "A", ingredients: dish("rizek").ingredients }), meal({ title: "B", ingredients: dish("bramboraky").ingredients })], name);
    const by = Object.fromEntries(lines.map((l) => [l.name, l]));
    expect(by.Potatoes).toMatchObject({ amount: 2 * 250 + 2 * 300, meals: ["A", "B"] });
    expect(by.Eggs.amount).toBe(2); // half an egg each, twice two people
    expect(by.Oil).toBeUndefined();
    expect(lines.length).toBe(new Set(lines.map((l) => l.name)).size);
  });
  it("sees through case and accents, and an amountless line folds into one with an amount", () => {
    const own = (nm: string, qty: number): Ingredient => ({ name: nm, qty, unit: "ml" });
    expect(shoppingLines([meal({ ingredients: [own("Mléko", 100)] }), meal({ ingredients: [own("mleko ", 100), own("MLÉKO", 0)] })], name)).toMatchObject([{ name: "Mléko", amount: 400 }]);
  });
  it("only asks for portions not listed yet, and nothing for a cooked meal", () => {
    const m = meal({ listed: 2, portions: [{ memberId: "me", n: 2 }, { memberId: "p", n: 1 }], ingredients: [{ name: "Rice", qty: 100, unit: "g" }] });
    expect(shoppingLines([m], name)[0].amount).toBe(100);
    expect(unlisted({ ...m, cookedAt: 1 })).toBe(0);
    expect(unlisted({ ...m, listed: 9 })).toBe(0);
  });
  it("raises what is on the list, never doubles it, and leaves amounts it can't read", () => {
    const lines = shoppingLines([meal({ ingredients: [{ name: "Milk", qty: 250, unit: "ml" }, { name: "Eggs", qty: 1, unit: "pc" }, { name: "Rice", qty: 100, unit: "g" }] })], name);
    const steps = listSteps(lines, [{ id: "1", title: "milk", qty: "1 l" }, { id: "2", title: "Eggs", qty: "a box" }], "en");
    expect(steps.map((x) => [x.kind, "qty" in x ? x.qty : undefined])).toEqual([["more", "1.5 l"], ["have", undefined], ["new", "200 g"]]);
  });
  it("writes amounts it can read back in every language", () => {
    for (const locale of ["en-GB", "cs-CZ", "pl-PL", "uk-UA", "bg-BG"]) {
      expect(readQty(qtyText(1500, "g", locale))).toEqual({ amount: 1500, unit: "g" });
      expect(readQty(qtyText(0.5, "pc", locale))).toEqual({ amount: 0.5, unit: "pc" });
    }
    expect(readQty("some")).toBeNull();
    expect(readQty(undefined)).toBeNull();
  });
});

describe("your own meals", () => {
  it("reads one ingredient per line for the portions given and writes it back", () => {
    const list = readIngredients("1,5 kg Potatoes\n2 onions\nsour cream\n\n2 dl milk", 4, new Map([["potatoes", "potatoes"]]));
    expect(list).toEqual([{ k: "potatoes", name: "Potatoes", qty: 375, unit: "g" }, { name: "onions", qty: 0.5, unit: "pc" }, { name: "sour cream", qty: 0, unit: "pc" }, { name: "milk", qty: 50, unit: "ml" }]);
    expect(writeIngredients(list, 4, name)).toBe("1.5 kg Potatoes\n2 onions\nsour cream\n200 ml milk");
  });
});

describe("estimates and portions", () => {
  it("every built-in dish has a rough energy and cost in a believable range", () => {
    for (const d of DISHES) {
      const k = kcalEstimate(d)!;
      expect(k % 50, d.id).toBe(0);
      expect(k, d.id).toBeGreaterThan(300);
      expect(k, d.id).toBeLessThan(1200);
      expect(d.ingredients.every((i) => i.k! in FOODS)).toBe(true);
      const c = costEstimate(meal({ ingredients: d.ingredients }), "CZK", [], [])!;
      expect(c.from).toBe("table");
      expect(c.minor, d.id).toBeGreaterThan(2000);
      expect(c.minor, d.id).toBeLessThan(25000);
    }
  });
  it("says nothing when it can't tell, and your own guess wins", () => {
    const own = [{ name: "Mystery", qty: 100, unit: "g" as const }];
    expect(kcalEstimate({ ingredients: own })).toBeNull();
    expect(kcalEstimate({ ingredients: [{ k: "potatoes", name: "Potatoes", qty: 3, unit: "pc" }] })).toBeNull();
    expect(kcalEstimate({ ingredients: own, kcal: 420 })).toBe(420);
    expect(costEstimate(meal({ ingredients: dish("gulas").ingredients }), "EUR", [], [])).toBeNull();
  });
  it("uses what the same dish cost here last time, by portion", () => {
    const past = meal({ source: "gulas", date: "2026-12-01", expenseId: "e", portions: [{ memberId: "me", n: 2 }] });
    const next = meal({ source: "gulas", portions: [{ memberId: "me", n: 3 }] });
    expect(costEstimate(next, "EUR", [past, next], [{ id: "e", currency: "EUR", totalMinor: 1000 }])).toEqual({ minor: 1500, from: "paid" });
    expect(costEstimate({ ...next, spaceId: "other" }, "EUR", [past], [{ id: "e", currency: "EUR", totalMinor: 1000 }])).toBeNull();
  });
  it("portions move in halves from none to four and weigh the split", () => {
    let p = setPortion(defaultPortions(["me", "p"]), "p", 0.5);
    p = setPortion(p, "me", 9);
    expect(p).toEqual([{ memberId: "me", n: 4 }, { memberId: "p", n: 0.5 }]);
    expect(portionWeights({ portions: setPortion(p, "me", -1) })).toEqual([{ memberId: "p", weight: 1 }]);
  });
});
