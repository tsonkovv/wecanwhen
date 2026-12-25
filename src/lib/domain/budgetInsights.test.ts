import { describe, expect, it } from "vitest";
import { paceEnd, type BudgetCategory, type BudgetExpense } from "./budget";
import { busiestWeekday, costsIn, lineMonths, monthTotals, monthsUnder, quietDays, spendDays } from "./budgetInsights";

const cost = (title: string, date: string, euros: number, currency: "EUR" | "CZK" = "EUR"): BudgetExpense => ({
  id: `${title} ${date}`, title, date, currency, totalMinor: euros * 100, paidBy: "me", shares: [{ memberId: "me", amountMinor: euros * 100 }],
});
const LINES: BudgetCategory[] = [
  { id: "r", name: "Rent", plannedMinor: 120_000, preset: "rent" },
  { id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" },
];

describe("month by month", () => {
  const costs = [cost("Rent", "2026-10-01", 1200), cost("Rent", "2026-12-01", 1200), cost("Lidl", "2026-12-05", 40), cost("Taxi", "2026-12-05", 900, "CZK")];
  it("adds up each month in one currency, oldest first, with quiet months in between", () => {
    expect(monthTotals(costs, "EUR", "2026-12")).toEqual([
      { month: "2026-10", minor: 120_000, count: 1 },
      { month: "2026-11", minor: 0, count: 0 },
      { month: "2026-12", minor: 124_000, count: 2 },
    ]);
  });
  it("starts at the first month with a cost and shows six at most", () => {
    const year = Array.from({ length: 12 }, (_, i) => cost("Rent", `2026-${String(i + 1).padStart(2, "0")}-01`, 100));
    expect(monthTotals(year, "EUR", "2026-12").map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(monthTotals(year, "EUR", "2026-02").map((m) => m.month)).toEqual(["2026-01", "2026-02"]);
    expect(monthTotals([], "EUR", "2026-12")).toEqual([]);
  });
  it("keeps the month you are in, also before its first cost", () => {
    expect(monthTotals([cost("Rent", "2026-11-01", 5)], "EUR", "2026-12").map((m) => m.minor)).toEqual([500, 0]);
  });
  it("counts the finished months in a row that stayed inside the budget", () => {
    const t = (month: string, euros: number) => ({ month, minor: euros * 100, count: euros ? 1 : 0 });
    expect(monthsUnder([t("2026-09", 90), t("2026-10", 120), t("2026-11", 80), t("2026-12", 10)], 10_000, "2026-12")).toBe(1);
    expect(monthsUnder([t("2026-10", 100), t("2026-11", 80), t("2026-12", 500)], 10_000, "2026-12")).toBe(2);
    // A month nobody logged anything in says nothing about the budget.
    expect(monthsUnder([t("2026-10", 100), t("2026-11", 0), t("2026-12", 0)], 10_000, "2026-12")).toBe(0);
    expect(monthsUnder([], 10_000, "2026-12")).toBe(0);
  });
});

describe("the days money goes on", () => {
  const month = [cost("Rent", "2026-12-01", 1200), cost("Lidl", "2026-12-05", 40), cost("Taxi", "2026-12-05", 10), cost("Coffee", "2026-12-08", 4), cost("Rent", "2026-11-01", 1200)];
  it("has every day of the month, with a level that one big day doesn't flatten", () => {
    const days = spendDays(month, "EUR", "2026-12");
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ day: 1, minor: 120_000, count: 1, level: 4 });
    expect(days[4]).toEqual({ day: 5, minor: 5_000, count: 2, level: 3 });
    expect(days[7]).toEqual({ day: 8, minor: 400, count: 1, level: 1 });
    expect(days[1]).toEqual({ day: 2, minor: 0, count: 0, level: 0 });
  });
  it("gives a lone spending day the middle, and equal days the same level", () => {
    expect(spendDays([cost("Lidl", "2026-12-05", 40)], "EUR", "2026-12")[4].level).toBe(2);
    const twins = spendDays([cost("a", "2026-12-05", 40), cost("b", "2026-12-06", 40), cost("c", "2026-12-07", 80)], "EUR", "2026-12");
    expect([twins[4].level, twins[5].level, twins[6].level]).toEqual([1, 1, 4]);
  });
  it("counts the days without spending up to today", () => {
    const days = spendDays(month, "EUR", "2026-12");
    expect(quietDays(days, 8)).toBe(5);
    expect(quietDays(days, 31)).toBe(28);
  });
});

describe("the busiest weekday", () => {
  // Saturdays: 2026-11-07, 14, 21, 28, 12-05, 12, 19.
  const sats = ["2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28", "2026-12-05", "2026-12-12", "2026-12-19"].map((d) => cost("Lidl", d, 60));
  const small = ["2026-11-10", "2026-11-18", "2026-12-02", "2026-12-15"].map((d) => cost("Coffee", d, 5));
  it("names the weekday most day-to-day money goes on, and what it comes to each time", () => {
    // Seven weeks from the first cost to today, a cost on every one of their Saturdays.
    expect(busiestWeekday({ expenses: [...sats, ...small], currency: "EUR", today: "2026-12-24" })).toEqual({ weekday: 6, averageMinor: 6_000 });
  });
  it("leaves out what is paid anyway, like rent", () => {
    const rent = ["2026-11-01", "2026-12-01"].map((d) => cost("Rent", d, 1200));
    expect(busiestWeekday({ expenses: [...sats, ...small, ...rent], currency: "EUR", today: "2026-12-24", skip: (e) => e.title === "Rent" })?.weekday).toBe(6);
  });
  it("says nothing on thin evidence", () => {
    expect(busiestWeekday({ expenses: sats.slice(5), currency: "EUR", today: "2026-12-24" })).toBeNull(); // two weeks of costs
    expect(busiestWeekday({ expenses: [], currency: "EUR", today: "2026-12-24" })).toBeNull();
    // The same every day: no weekday stands out.
    const daily = Array.from({ length: 40 }, (_, i) => cost("Lunch", new Date(Date.UTC(2026, 10, 14 + i)).toISOString().slice(0, 10), 8));
    expect(busiestWeekday({ expenses: daily, currency: "EUR", today: "2026-12-23" })).toBeNull();
    // One big day is a day, not a habit.
    expect(busiestWeekday({ expenses: [...small, cost("Sofa", "2026-12-06", 900), cost("Tea", "2026-11-12", 4)], currency: "EUR", today: "2026-12-24" })).toBeNull();
  });
  it("looks at the last eight weeks only", () => {
    const old = Array.from({ length: 10 }, (_, i) => cost("Dinner", new Date(Date.UTC(2026, 5, 7 + 7 * i)).toISOString().slice(0, 10), 200));
    expect(busiestWeekday({ expenses: [...old, ...sats, ...small], currency: "EUR", today: "2026-12-24" })?.weekday).toBe(6);
  });
});

describe("one line of the budget", () => {
  const costs = [cost("Lidl", "2026-11-05", 30), cost("Lidl", "2026-12-05", 40), cost("Groceries", "2026-12-19", 25), cost("Taxi", "2026-12-20", 10), cost("Rent", "2026-12-01", 1200)];
  it("goes month by month", () => {
    expect(lineMonths(costs, "EUR", LINES, "g", ["2026-10", "2026-11", "2026-12"])).toEqual([0, 3_000, 6_500]);
    expect(lineMonths(costs, "EUR", LINES, "other", ["2026-12"])).toEqual([1_000]);
  });
  it("lists a month's costs, newest first, all of them or one line's", () => {
    expect(costsIn(costs, "EUR", "2026-12").map((e) => e.title)).toEqual(["Taxi", "Groceries", "Lidl", "Rent"]);
    expect(costsIn(costs, "EUR", "2026-12", { lines: LINES, id: "g" }).map((e) => e.title)).toEqual(["Groceries", "Lidl"]);
    expect(costsIn(costs, "EUR", "2026-12", { lines: LINES, id: "other" }).map((e) => e.title)).toEqual(["Taxi"]);
  });
  it("follows the category picked for a cost", () => {
    const picked = [{ ...cost("Taxi", "2026-12-20", 10), category: "groceries" }, cost("Lidl", "2026-12-05", 40)];
    expect(lineMonths(picked, "EUR", LINES, "g", ["2026-12"])).toEqual([5_000]);
    expect(costsIn(picked, "EUR", "2026-12", { lines: LINES, id: "other" })).toEqual([]);
  });
  it("keeps the order given within a day: a new cost is put at the front", () => {
    const twice = [cost("Second", "2026-12-05", 2), cost("First", "2026-12-05", 1)];
    expect(costsIn(twice, "EUR", "2026-12").map((e) => e.title)).toEqual(["Second", "First"]);
  });
});

describe("where the month ends at today's pace", () => {
  it("carries day-to-day spending on and takes fixed lines as planned, or as paid when that is more", () => {
    // 100 a day-to-day in 10 of 30 days → 300, and rent of 1200 still to come.
    expect(paceEnd({ flexSpentMinor: 10_000, fixedMinor: 120_000, day: 10, days: 30 })).toBe(150_000);
  });
  it("waits for a few days, and has nothing to add on the last one", () => {
    expect(paceEnd({ flexSpentMinor: 10_000, fixedMinor: 0, day: 4, days: 30 })).toBeNull();
    expect(paceEnd({ flexSpentMinor: 10_000, fixedMinor: 0, day: 30, days: 30 })).toBeNull();
    expect(paceEnd({ flexSpentMinor: 0, fixedMinor: 120_000, day: 12, days: 30 })).toBeNull();
  });
});
