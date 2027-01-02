// WeCanEat (WCW-212) in the store: plan, list, split, delete, export, and leaving a space. Fictional data.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ingredient } from "./domain/meals";

beforeEach(() => {
  vi.resetModules();
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) });
});

const name = (i: Ingredient) => i.name;
const potatoes: Ingredient = { k: "potatoes", name: "Potatoes", qty: 250, unit: "g" };
async function setup() {
  const { actions, getState } = await import("./store");
  const base = { v: 1, profile: { name: "Alex", onboarded: true, currency: "CZK" } };
  const space = (id: string) => ({ id, name: id, kind: "household", createdAt: 1, owner: "me", members: [{ id: "me", name: "Alex" }, { id: "p", name: "Sam" }] });
  actions.importJSON(JSON.stringify({ ...base, spaces: [space("home"), space("trip")] }));
  const start = new Date(2026, 11, 22, 18).getTime();
  const plan = (spaceId = "home", title = "Pancakes") => actions.planMeal({ spaceId, title, source: "bramboraky", ingredients: [potatoes], portions: [{ memberId: "me", n: 1 }, { memberId: "p", n: 2 }], start, end: start + 3_600_000 });
  return { actions, getState, plan };
}

describe("meals in the store", () => {
  it("a dinner is a plan in the calendar; removing it takes both and Undo brings both back", async () => {
    const { actions, getState, plan } = await setup();
    const id = plan();
    const m = getState().meals[0];
    expect(getState().events.find((e) => e.id === m.eventId)?.title).toBe("Pancakes");
    expect(m.date).toBe("2026-12-22");
    const undo = actions.deleteMeal(id);
    expect([getState().meals.length, getState().events.length]).toEqual([0, 0]);
    undo();
    expect([getState().meals.length, getState().events.length]).toEqual([1, 1]);
  });

  it("two dinners make one line; a second run adds nothing; more portions add the difference; Undo restores", async () => {
    const { actions, getState, plan } = await setup();
    actions.addShopping("home", ["1 kg potatoes"]);
    const ids = [plan(), plan()];
    const r = actions.listMeals("home", ids, name);
    const open = () => getState().shopping.filter((x) => x.spaceId === "home").map((x) => `${x.title} ${x.qty}`);
    expect(r.count).toBe(1);
    expect(open()).toEqual(["potatoes 2.5 kg"]);
    expect(actions.listMeals("home", ids, name).count).toBe(0);
    actions.editMeal(ids[0], { portions: [{ memberId: "me", n: 3 }, { memberId: "p", n: 2 }] });
    actions.listMeals("home", ids, name).undo();
    expect(open()).toEqual(["potatoes 2.5 kg"]);
    r.undo();
    expect(open()).toEqual(["potatoes 1 kg"]);
  });

  it("splits by portions as an ordinary cost, to the last haléř, and Undo removes it", async () => {
    const { actions, getState, plan } = await setup();
    const id = plan();
    const undo = actions.splitMeal(id, 10000, "me", "CZK");
    const e = getState().expenses[0];
    expect(e.shares.reduce((n, x) => n + x.amountMinor, 0)).toBe(10000);
    expect(e.shares.find((x) => x.memberId === "p")!.amountMinor).toBeGreaterThan(6600);
    expect(getState().meals[0].expenseId).toBe(e.id);
    undo();
    expect(getState().expenses).toEqual([]);
    expect(getState().meals[0].expenseId).toBeUndefined();
    actions.editMeal(id, { portions: [] });
    expect(() => actions.splitMeal(id, 10000, "me", "CZK")).toThrow();
  });

  it("export holds only this space's food; delete clears it and leaves the other space, groceries and costs", async () => {
    const { actions, getState, plan } = await setup();
    const id = plan();
    plan("trip", "Secret stew");
    actions.saveMealTemplate({ spaceId: "home", title: "Soup", serves: 2, ingredients: [potatoes] });
    actions.listMeals("home", [id], name);
    actions.splitMeal(id, 5000, "me", "CZK");
    const file = actions.exportFoodJSON("home");
    expect(file).not.toContain("Secret stew");
    expect(JSON.parse(file)).toMatchObject({ format: "wecanwhen-meals", meals: [{ title: "Pancakes", portions: [{ name: "Alex", n: 1 }, { name: "Sam", n: 2 }] }], ownMeals: [{ title: "Soup" }] });
    actions.deleteFoodData("home");
    const s = getState();
    expect(s.meals.map((m) => m.title)).toEqual(["Secret stew"]);
    expect(s.events.map((e) => e.title)).toEqual(["Secret stew"]);
    expect([s.mealTemplates.length, s.shopping.length, s.expenses.length]).toEqual([0, 1, 1]);
  });

  it("own meals: save, change in place, delete with Undo; a deleted space takes its food along", async () => {
    const { actions, getState, plan } = await setup();
    const id = actions.saveMealTemplate({ spaceId: "home", title: "Soup", serves: 2, ingredients: [] });
    actions.saveMealTemplate({ id, spaceId: "home", title: "Better soup", serves: 2, ingredients: [] });
    expect(getState().mealTemplates.map((t) => t.title)).toEqual(["Better soup"]);
    actions.deleteMealTemplate(id)();
    expect(getState().mealTemplates.length).toBe(1);
    plan();
    actions.deleteSpace("home");
    expect([getState().meals.length, getState().mealTemplates.length]).toEqual([0, 0]);
  });

  it("someone removed from the space loses their portion of dinners to come", async () => {
    const { actions, getState, plan } = await setup();
    plan();
    actions.removeMember("home", "p");
    expect(getState().meals[0].portions).toEqual([{ memberId: "me", n: 1 }]);
  });

  it("a backup with meals comes back whole; a damaged one is refused", async () => {
    const { actions, getState, plan } = await setup();
    plan();
    const file = actions.exportJSON();
    actions.importJSON(file);
    expect(getState().meals.length).toBe(1);
    const bad = JSON.parse(file);
    bad.meals[0].portions = "two";
    expect(() => actions.importJSON(JSON.stringify(bad))).toThrow();
  });
});
