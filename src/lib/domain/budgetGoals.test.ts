import { describe, expect, it } from "vitest";
import { cleanGoals, type BudgetCategory, type BudgetExpense, type SpendGoal } from "./budget";
import { goalIdeas, goalScores, goalStarts, roundFigure, usualDaily, withGoal } from "./budgetGoals";
import { readMonth } from "./budgetMonth";

const cost = (title: string, date: string, euros: number): BudgetExpense => ({
  id: `${title} ${date} ${euros}`, title, date, currency: "EUR", totalMinor: euros * 100, paidBy: "me", shares: [{ memberId: "me", amountMinor: euros * 100 }],
});
const LINES: BudgetCategory[] = [
  { id: "r", name: "Rent", plannedMinor: 120_000, preset: "rent" },
  { id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" },
  { id: "e", name: "Eating out", plannedMinor: 25_000, preset: "eating" },
  { id: "d", name: "Dog", plannedMinor: 3_000 },
];
/** Eating out: 200 a month, half of it by the 15th. Groceries: 100 every week. */
const past = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [
  cost("Rent", `${m}-01`, 1200),
  cost("Pizza", `${m}-05`, 60), cost("Dinner", `${m}-14`, 40), cost("Dinner", `${m}-21`, 50), cost("Sushi", `${m}-28`, 50),
  ...["03", "10", "17", "24"].map((d) => cost("Lidl", `${m}-${d}`, 100)),
]);
const EATING: SpendGoal = { id: "1", line: "eating", capMinor: 18_000 };
const score = (now: BudgetExpense[], goals: SpendGoal[] = [EATING], today = "2026-12-15", month = "2026-12") => {
  const costs = [...now, ...past];
  const m = readMonth({ expenses: costs, currency: "EUR", month, today, budgetMinor: 190_000, lines: LINES, memberIds: ["me"] })!;
  return goalScores({ goals, costs, currency: "EUR", m, now: "2026-12" });
};

describe("what counts as a goal", () => {
  it("is one amount per line, or for the whole month", () => {
    const goals: SpendGoal[] = [{ id: "1", capMinor: 100 }, { id: "2", line: "eating", capMinor: 200 }, { id: "3", line: "eating", capMinor: 300 }, { id: "4", capMinor: 400 }];
    expect(cleanGoals(goals, LINES).map((g) => g.id)).toEqual(["1", "2"]);
  });
  it("goes when its line does, and when it is not an amount", () => {
    expect(cleanGoals([{ id: "1", line: "kids", capMinor: 100 }, { id: "2", capMinor: 0 }, { id: "3", line: "d", capMinor: 1.5 }], LINES)).toEqual([]);
  });
  it("remembers a built-in line by its word", () => {
    expect(cleanGoals([{ id: "1", line: "e", capMinor: 100 }], LINES)).toEqual([{ id: "1", line: "eating", capMinor: 100 }]);
  });
  it("changes the goal a line already has instead of adding a second", () => {
    const one = withGoal([], { id: "1", line: "eating", capMinor: 100 }, LINES);
    expect(withGoal(one, { id: "2", line: "eating", capMinor: 200 }, LINES)).toEqual([{ id: "2", line: "eating", capMinor: 200 }]);
    // Moved to another line, it is still the same goal.
    expect(withGoal(one, { id: "1", line: "d", capMinor: 200 }, LINES)).toEqual([{ id: "1", line: "d", capMinor: 200 }]);
    expect(withGoal(one, { id: "3", capMinor: 900 }, LINES).map((g) => g.id)).toEqual(["1", "3"]);
  });
});

describe("how the month is going", () => {
  it("is on track while the usual rest of the month still fits", () => {
    const [g] = score([cost("Pizza", "2026-12-04", 70)]);
    expect(g).toMatchObject({ lineId: "e", capMinor: 18_000, spentMinor: 7_000, leftMinor: 11_000, state: "on-track", usualMinor: 20_000, usualByNowMinor: 10_000, endMinor: 17_000 });
  });
  it("says so when it is heading over: spent, and what usually still comes", () => {
    expect(score([cost("Pizza", "2026-12-04", 120)])[0]).toMatchObject({ state: "fast", endMinor: 22_000 });
  });
  it("does not warn before anything is spent, also when the goal is below what is usual", () => {
    expect(score([], [EATING], "2026-12-01")[0]).toMatchObject({ spentMinor: 0, state: "on-track", endMinor: null });
  });
  it("is over once the goal is passed", () => {
    expect(score([cost("Pizza", "2026-12-04", 181)])[0]).toMatchObject({ state: "over", leftMinor: -100 });
    expect(score([cost("Pizza", "2026-12-04", 180)])[0].state).not.toBe("over");
  });
  it("has no forecast for rent and bills: they are paid once", () => {
    expect(score([cost("Rent", "2026-12-01", 1200)], [{ id: "1", line: "rent", capMinor: 120_000 }])[0]).toMatchObject({ state: "on-track", endMinor: null });
  });
  it("carries a line on at its own pace when there is nothing to compare with, but not from one or two costs", () => {
    const dog = (n: number) => Array.from({ length: n }, (_, i) => ({ ...cost("Vet", `2026-12-0${i + 2}`, 10), category: "d" }));
    const goal = [{ id: "1", line: "d", capMinor: 5_000 }];
    expect(score(dog(3), goal)[0]).toMatchObject({ usualByNowMinor: null, endMinor: 6_200, state: "fast" });
    expect(score(dog(2), goal)[0]).toMatchObject({ endMinor: null, state: "on-track" });
  });
  it("reads the whole month like the page's headline does: today's pace, with rent as planned", () => {
    const [g] = score([cost("Lidl", "2026-12-03", 100), cost("Pizza", "2026-12-04", 50)], [{ id: "1", capMinor: 160_000 }]);
    // 150 in 15 of 31 days → 310, and rent of 1200 still to come.
    expect(g).toMatchObject({ lineId: null, spentMinor: 15_000, endMinor: 151_000, state: "on-track", usualMinor: 180_000 });
  });
  it("leaves out a goal whose line is gone, and puts the whole month first", () => {
    const goals: SpendGoal[] = [{ id: "x", line: "kids", capMinor: 1 }, { id: "g", line: "groceries", capMinor: 40_000 }, EATING, { id: "m", capMinor: 170_000 }];
    expect(score([], goals).map((g) => g.goal.id)).toEqual(["m", "g", "1"]);
  });
});

describe("how it went before", () => {
  it("has the months side by side and how often the goal was kept", () => {
    const cheap = cost("Pizza", "2026-08-05", 90);
    const costs = [cost("Pizza", "2026-12-04", 70), ...past, cheap];
    const m = readMonth({ expenses: costs, currency: "EUR", month: "2026-12", today: "2026-12-15", budgetMinor: 190_000, lines: LINES, memberIds: ["me"] })!;
    const [g] = goalScores({ goals: [EATING], costs, currency: "EUR", m, now: "2026-12" });
    expect(g.months.map((x) => [x.month, x.minor])).toEqual([["2026-08", 9_000], ["2026-09", 20_000], ["2026-10", 20_000], ["2026-11", 20_000], ["2026-12", 7_000]]);
    expect(g.kept).toEqual({ under: 1, of: 4 });
  });
  it("does not count a month nobody noted anything in", () => {
    const costs = [cost("Lidl", "2026-09-05", 10), cost("Lidl", "2026-12-05", 10)];
    const m = readMonth({ expenses: costs, currency: "EUR", month: "2026-12", today: "2026-12-15", budgetMinor: 190_000, lines: LINES, memberIds: ["me"] })!;
    expect(goalScores({ goals: [EATING], costs, currency: "EUR", m, now: "2026-12" })[0].kept).toEqual({ under: 1, of: 1 });
  });
  it("says of a finished month whether it was met", () => {
    expect(score([], [EATING], "2026-12-15", "2026-11")[0]).toMatchObject({ state: "missed", leftMinor: -2_000, endMinor: null });
    expect(score([], [{ ...EATING, capMinor: 20_000 }], "2026-12-15", "2026-11")[0].state).toBe("met");
    expect(score([], [EATING], "2026-12-15", "2026-07")[0].state).toBe("none");
  });
});

describe("a usual month, day by day", () => {
  it("is the average of the last three, for one line or for everything", () => {
    const eating = usualDaily(past, "EUR", "2026-12", { lines: LINES, id: "e" })!;
    expect(eating).toHaveLength(31);
    expect(eating[4]).toBe(6_000);
    expect(eating.reduce((a, b) => a + b, 0)).toBe(20_000);
    expect(usualDaily(past, "EUR", "2026-12")![0]).toBe(120_000);
  });
  it("puts the days a shorter month doesn't have on its last one", () => {
    const costs = [cost("Pizza", "2027-01-30", 10), cost("Pizza", "2027-01-31", 20)];
    const feb = usualDaily(costs, "EUR", "2027-02")!;
    expect(feb).toHaveLength(28);
    expect(feb[27]).toBe(3_000);
  });
  it("is nothing without earlier months", () => {
    expect(usualDaily([cost("Pizza", "2026-12-02", 5)], "EUR", "2026-12")).toBeNull();
  });
});

describe("amounts to choose from", () => {
  it("rounds the way people do", () => {
    expect([1_750, 8_300, 21_700, 73_000, 486_000, 1_260_000].map((n) => roundFigure(n))).toEqual([1_800, 8_500, 22_000, 75_000, 490_000, 1_250_000]);
    expect(roundFigure(21_700, Math.floor)).toBe(21_000);
  });
  it("offers a little less than usual, the usual, the plan and the best month, each once", () => {
    expect(goalIdeas({ usualMinor: 21_700, planMinor: 25_000, pastMinor: [21_000, 16_050, 28_050] })).toEqual([
      { kind: "less", minor: 20_000 }, { kind: "usual", minor: 22_000 }, { kind: "plan", minor: 25_000 }, { kind: "best", minor: 16_100 },
    ]);
    expect(goalIdeas({ usualMinor: 10_000, planMinor: 10_000, pastMinor: [10_000] })).toEqual([{ kind: "less", minor: 9_000 }, { kind: "usual", minor: 10_000 }]);
    expect(goalIdeas({ usualMinor: null, planMinor: 25_000, pastMinor: [] })).toEqual([{ kind: "plan", minor: 25_000 }]);
    expect(goalIdeas({ usualMinor: null, planMinor: 0, pastMinor: [] })).toEqual([]);
  });
  it("starts with the biggest day-to-day lines that have a habit to go by", () => {
    const m = readMonth({ expenses: past, currency: "EUR", month: "2026-12", today: "2026-12-15", budgetMinor: 190_000, lines: LINES, memberIds: ["me"] })!;
    expect(goalStarts({ costs: past, currency: "EUR", m, goals: [] })).toEqual([{ line: "groceries", capMinor: 36_000, usualMinor: 40_000 }, { line: "eating", capMinor: 18_000, usualMinor: 20_000 }]);
    expect(goalStarts({ costs: past, currency: "EUR", m, goals: [EATING] }).map((x) => x.line)).toEqual(["groceries"]);
    const once = past.filter((e) => e.date < "2026-10");
    const m1 = readMonth({ expenses: once, currency: "EUR", month: "2026-12", today: "2026-12-15", budgetMinor: 190_000, lines: LINES, memberIds: ["me"] })!;
    expect(goalStarts({ costs: once, currency: "EUR", m: m1, goals: [] })).toEqual([]);
  });
});
