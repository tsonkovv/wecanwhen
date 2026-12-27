import { describe, expect, it } from "vitest";
import { budgetInUse, budgetOnToday, entryKindOf, hasExpense, weekSunday, weeklyQueue } from "./simplify";
import { sundayStep } from "./sundayMinute";
import { simplifyOn } from "../simplify";

describe("Simplify ship-now (WCW-185)", () => {
  it("is on unless the build switches it off", () => {
    expect(simplifyOn(undefined)).toBe(true);
    expect(simplifyOn("")).toBe(true);
    expect(simplifyOn("on")).toBe(true);
    expect(simplifyOn("off")).toBe(false);
    expect(simplifyOn("0")).toBe(false);
    expect(simplifyOn(" FALSE ")).toBe(false);
  });

  it("item 5: the budget card waits until the space uses money, and stays once it does", () => {
    const none = { budgets: [], expenses: [] };
    expect(budgetInUse(none, "a")).toBe(false);
    expect(budgetInUse(none, undefined)).toBe(false);
    expect(budgetInUse({ budgets: [{ spaceId: "a", monthlyMinor: 50000 }], expenses: [] }, "a")).toBe(true);
    expect(budgetInUse({ budgets: [{ spaceId: "a", monthlyMinor: 0 }], expenses: [] }, "a")).toBe(false);
    expect(budgetInUse({ budgets: [], expenses: [{ spaceId: "a" }] }, "a")).toBe(true);
    expect(budgetInUse({ budgets: [], expenses: [{ spaceId: "b" }] }, "a")).toBe(false);
    // Free: Today never shows a card that is only a lock. The Budget tab says what a budget adds (WCW-226).
    expect(budgetOnToday({ budgets: [], expenses: [{ spaceId: "a" }] }, "a", false)).toBe(false);
    expect(budgetOnToday({ budgets: [{ spaceId: "a", monthlyMinor: 1 }], expenses: [] }, "a", false)).toBe(false);
    expect(budgetOnToday({ budgets: [], expenses: [{ spaceId: "a" }] }, "a", true)).toBe(true);
    expect(budgetOnToday({ budgets: [{ spaceId: "a", monthlyMinor: 1 }], expenses: [] }, "a", true)).toBe(true);
    expect(budgetOnToday(none, "a", true)).toBe(false);
    expect(hasExpense({ expenses: [{ spaceId: "a" }] }, "a")).toBe(true);
    expect(hasExpense({ expenses: [] }, "a")).toBe(false);
  });

  it("item 9: preselects a kind only from the page someone came from", () => {
    expect(entryKindOf("couple")).toBe("couple");
    expect(entryKindOf("Home")).toBe("household");
    expect(entryKindOf("trip")).toBe("friends");
    expect(entryKindOf(null)).toBeNull();
    expect(entryKindOf("personal")).toBeNull();
    expect(entryKindOf("toString")).toBeNull();
  });

  it("item 7: one weekly card, the most time-bound first", () => {
    expect(weeklyQueue({ kept: true, minute: true, recap: true })).toEqual(["kept", "recap", "minute"]);
    expect(weeklyQueue({ kept: false, minute: true, recap: true })[0]).toBe("recap");
    expect(weeklyQueue({ kept: false, minute: true, recap: false })[0]).toBe("minute");
    expect(weeklyQueue({ kept: false, minute: false, recap: false })).toEqual([]);
  });

  it("item 7: the week's Sunday", () => {
    expect(weekSunday("2026-12-20", 0)).toBe("2026-12-20");
    expect(weekSunday("2026-12-23", 3)).toBe("2026-12-20");
    expect(weekSunday("2027-01-02", 6)).toBe("2026-12-27");
  });

  it("item 7: shift workers get the minute on their first open of the week, once, only while the week has no plan", () => {
    const base = { pref: true, hasCompany: true, hadPlan: true, plansAhead: 0, flexible: true };
    // Wednesday, not done this week
    expect(sundayStep({ ...base, today: "2026-12-23", weekday: 3, done: "2026-12-13" })).toBe("pick");
    // done on Monday this week
    expect(sundayStep({ ...base, today: "2026-12-23", weekday: 3, done: "2026-12-21" })).toBeNull();
    // a plan is already in
    expect(sundayStep({ ...base, today: "2026-12-23", weekday: 3, done: null, plansAhead: 1 })).toBeNull();
    // never offered midweek: the yes still comes on a Sunday
    expect(sundayStep({ ...base, pref: null, today: "2026-12-23", weekday: 3, done: null })).toBeNull();
    // everyone else: Sunday only, as before
    expect(sundayStep({ ...base, flexible: false, today: "2026-12-23", weekday: 3, done: null })).toBeNull();
    expect(sundayStep({ ...base, flexible: false, today: "2026-12-20", weekday: 0, done: null })).toBe("pick");
  });
});
