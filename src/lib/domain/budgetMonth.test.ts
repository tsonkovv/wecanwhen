import { describe, expect, it } from "vitest";
import { budgetSpaces, dailyMinor, readMonth, startSpace } from "./budgetMonth";
import { splitEqually } from "./money";
import type { BudgetCategory, BudgetExpense } from "./budget";

const PAIR = ["me", "jamie"];
const cost = (title: string, paidBy: string, euros: number, date: string): BudgetExpense => ({ id: `${date} ${title}`, title, paidBy, currency: "EUR", totalMinor: euros * 100, shares: splitEqually(euros * 100, PAIR), date });
const LINES: BudgetCategory[] = [
  { id: "rent", name: "Rent", plannedMinor: 120000, preset: "rent" },
  { id: "bills", name: "Bills", plannedMinor: 20000, preset: "bills" },
  { id: "food", name: "Groceries", plannedMinor: 40000, preset: "groceries" },
  { id: "eat", name: "Eating out", plannedMinor: 10000, preset: "eating" },
];
const DECEMBER = [cost("Rent", "me", 1200, "2026-12-01"), cost("Energy", "jamie", 195, "2026-12-04"), cost("Groceries", "jamie", 140, "2026-12-09")];
const read = (over: Partial<Parameters<typeof readMonth>[0]> = {}) =>
  readMonth({ expenses: DECEMBER, currency: "EUR", month: "2026-12", today: "2026-12-24", budgetMinor: 190000, lines: LINES, memberIds: PAIR, ...over })!;

describe("one month of a budget", () => {
  it("sets rent and bills aside and shares out what is left over the days left", () => {
    const m = read();
    expect(m.leftMinor).toBe(36500);
    expect(m.daysLeft).toBe(8); // today can still be spent on
    expect(m.flexPlanMinor).toBe(50000);
    expect(m.flexSpentMinor).toBe(14000);
    expect(m.perDayMinor).toBe(4500);
    expect(m.basis).toBe("day-to-day");
  });

  it("has no daily figure on the month's last day", () => {
    expect(read({ today: "2026-12-31" }).perDayMinor).toBeNull();
  });

  it("has no daily figure once the month is over budget, and counts every cost against the whole budget", () => {
    const m = read({ expenses: [...DECEMBER, cost("Sofa", "me", 900, "2026-12-20")] });
    expect(m.isOver).toBe(true);
    expect(m.perDayMinor).toBeNull();
    expect(m.basis).toBe("whole");
  });

  it("has no daily figure when everything planned is rent and bills", () => {
    const m = read({ lines: LINES.slice(0, 2), budgetMinor: 140000 });
    expect(m.perDayMinor).toBeNull();
    expect(m.basis).toBe("whole");
  });

  it("reads a finished month as a whole", () => {
    const m = read({ today: "2027-01-05" });
    expect(m.isPast).toBe(true);
    expect(m.day).toBe(31);
    expect(m.daysLeft).toBe(0);
    expect(m.perDayMinor).toBeNull();
    expect(m.basis).toBe("whole");
  });

  it("reads a month without a budget: what was spent, nothing left to share out", () => {
    const m = read({ budgetMinor: 0, lines: [] });
    expect(m.spentMinor).toBe(153500);
    expect(m.perDayMinor).toBeNull();
    expect(m.isOver).toBe(false);
  });

  it("knows what a usual month comes to, and how much of it is not rent or bills", () => {
    // The last three months count, as for every "usually" on the page: August's sofa says nothing about them.
    const before = [cost("Sofa", "me", 5000, "2026-08-02"), ...["2026-09", "2026-10", "2026-11"].flatMap((m, i) => [cost("Rent", "me", 1200, `${m}-01`), cost("Energy", "jamie", 150, `${m}-04`), cost("Groceries", "jamie", 300 + 30 * i, `${m}-09`)])];
    const m = read({ expenses: [...before, ...DECEMBER] });
    expect(m.usualMinor).toBe(168000);
    expect(m.usualFlexMinor).toBe(33000);
    expect(m.rows.reduce((n, r) => n + (r.usualMinor ?? 0), 0)).toBe(m.usualMinor);
    // Without rent or bills in the budget there is nothing to tell apart, without earlier months nothing usual.
    expect(read({ expenses: [...before, ...DECEMBER], lines: LINES.slice(2) }).usualFlexMinor).toBeNull();
    expect(read()).toMatchObject({ usualMinor: null, usualFlexMinor: null });
  });

  it("gives nothing for a cost whose split is damaged, instead of a wrong sum", () => {
    const broken = { ...DECEMBER[0], shares: [{ memberId: "me", amountMinor: 1 }] };
    expect(readMonth({ expenses: [broken], currency: "EUR", month: "2026-12", today: "2026-12-24", budgetMinor: 190000, lines: LINES, memberIds: PAIR })).toBeNull();
  });

  it("adds up each day on the month's own basis", () => {
    const m = read();
    expect(dailyMinor(DECEMBER, "EUR", m)[0]).toBe(0); // the rent day stays off the day-to-day chart
    expect(dailyMinor(DECEMBER, "EUR", m)[3]).toBe(0); // and so does "Energy", a bill by its word
    expect(dailyMinor(DECEMBER, "EUR", m)[8]).toBe(14000);
    expect(dailyMinor(DECEMBER, "EUR", read({ budgetMinor: 0, lines: [] }))[0]).toBe(120000);
  });
  it("keeps a cost someone put under rent or bills off the day-to-day chart", () => {
    const deposit = { ...cost("Deposit", "me", 300, "2026-12-10"), category: "rent" };
    const costs = [...DECEMBER, deposit];
    expect(dailyMinor(costs, "EUR", read({ expenses: costs }))[9]).toBe(0);
  });
});

const sp = (id: string, kind: string, members = 2) => ({ id, kind, members: Array.from({ length: members }, (_, i) => ({ id: `${id}-${i}` })) });
const S = (over: object = {}) => ({ activeSpaceId: null as string | null, spaces: [sp("mine", "personal", 1), sp("home", "household"), sp("crew", "friends", 5)], budgets: [] as { spaceId: string; monthlyMinor: number }[], expenses: [] as { spaceId: string }[], ...over });

describe("which space the budget page is about", () => {
  it("offers every shared space, and the personal one only once it has a cost", () => {
    expect(budgetSpaces(S()).map((x) => x.id)).toEqual(["home", "crew"]);
    expect(budgetSpaces(S({ expenses: [{ spaceId: "mine" }] })).map((x) => x.id)).toEqual(["home", "crew", "mine"]);
  });

  it("falls back to the personal space when there is no other", () => {
    expect(budgetSpaces(S({ spaces: [sp("mine", "personal", 1)] })).map((x) => x.id)).toEqual(["mine"]);
  });

  it("opens the one asked for, else the one being looked at, else the one with a budget", () => {
    expect(startSpace(S(), "crew")?.id).toBe("crew");
    expect(startSpace(S({ activeSpaceId: "crew" }), null)?.id).toBe("crew");
    expect(startSpace(S({ budgets: [{ spaceId: "crew", monthlyMinor: 5000 }] }), null)?.id).toBe("crew");
    expect(startSpace(S(), "gone")?.id).toBe("home");
  });

  it("opens the couple or the household before friends when nobody has a budget", () => {
    expect(startSpace(S({ spaces: [sp("crew", "friends", 5), sp("home", "household")] }), null)?.id).toBe("home");
  });

  it("does not open a personal space that is only being looked at", () => {
    expect(startSpace(S({ activeSpaceId: "mine" }), null)?.id).toBe("home");
  });
});
