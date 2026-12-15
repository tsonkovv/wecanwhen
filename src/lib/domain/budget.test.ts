import { describe, expect, it } from "vitest";
import { daysInMonth, monthScore, payBackText, prevMonth, splitByItems, type BudgetExpense } from "./budget";
import { splitEqually } from "./money";

const ex = (id: string, title: string, paidBy: string, total: number, date: string, among = ["a", "b"]): BudgetExpense => ({
  id, title, paidBy, currency: "CZK", totalMinor: total, shares: splitEqually(total, among), date,
});

describe("months", () => {
  it("steps back over the year", () => {
    expect(prevMonth("2026-01")).toBe("2025-12");
    expect(prevMonth("2026-12")).toBe("2026-11");
    expect(daysInMonth("2028-02")).toBe(29);
  });
});

describe("monthScore", () => {
  const history = [
    ex("1", "Rent", "a", 600000, "2026-09-01"), ex("2", "Energy", "b", 150000, "2026-09-05"),
    ex("3", "Rent", "a", 600000, "2026-10-01"), ex("4", "Energy", "b", 150000, "2026-10-05"),
    ex("5", "Rent", "a", 600000, "2026-11-01"), ex("6", "Energy", "b", 150000, "2026-11-05"),
  ];

  it("scores spend, left, pace and each person's part", () => {
    const now = [ex("7", "Rent", "a", 600000, "2026-12-01"), ex("8", "energy ", "b", 190000, "2026-12-05"), ex("9", "Pizza", "b", 50000, "2026-12-10")];
    const r = monthScore({ expenses: [...history, ...now], currency: "CZK", month: "2026-12", budgetMinor: 950000, memberIds: ["a", "b"], today: "2026-12-15" });
    expect(r.spentMinor).toBe(840000);
    expect(r.leftMinor).toBe(110000);
    expect(r.paceMinor).toBe(Math.round((950000 * 15) / 31));
    expect(r.usualSpentMinor).toBe(750000);
    const a = r.people.find((p) => p.memberId === "a")!;
    const b = r.people.find((p) => p.memberId === "b")!;
    expect(a).toMatchObject({ paidMinor: 600000, partMinor: 420000, aheadMinor: 180000, usualMinor: 600000, vsUsualMinor: 0 });
    expect(b).toMatchObject({ paidMinor: 240000, partMinor: 420000, aheadMinor: -180000, usualMinor: 150000, vsUsualMinor: 90000 });
    expect(r.lines.map((l) => [l.title, l.totalMinor, l.vsUsualMinor])).toEqual([["Rent", 600000, 0], ["energy", 190000, 40000], ["Pizza", 50000, null]]);
  });

  it("works with no history and no costs; ignores other currencies", () => {
    const r = monthScore({ expenses: [{ ...ex("x", "Taxi", "a", 1000, "2026-12-02"), currency: "EUR" }], currency: "CZK", month: "2026-12", budgetMinor: 0, memberIds: ["a", "b"] });
    expect(r.spentMinor).toBe(0);
    expect(r.usualSpentMinor).toBeNull();
    expect(r.people.map((p) => p.usualMinor)).toEqual([null, null]);
    expect(r.paceMinor).toBe(0);
  });

  it("over budget gives a negative left", () => {
    const r = monthScore({ expenses: [ex("1", "Rent", "a", 1000, "2026-12-01")], currency: "CZK", month: "2026-12", budgetMinor: 500, memberIds: ["a", "b"] });
    expect(r.leftMinor).toBe(-500);
  });

  it("rejects a broken split or budget", () => {
    const bad = { ...ex("1", "Rent", "a", 1000, "2026-12-01"), totalMinor: 999 };
    expect(() => monthScore({ expenses: [bad], currency: "CZK", month: "2026-12", budgetMinor: 1, memberIds: [] })).toThrow();
    expect(() => monthScore({ expenses: [], currency: "CZK", month: "2026-12", budgetMinor: -1, memberIds: [] })).toThrow();
  });
});

describe("splitByItems", () => {
  it("adds delivery equally between the people who ordered, sums exactly", () => {
    const r = splitByItems([{ memberId: "a", amountMinor: 24900 }, { memberId: "b", amountMinor: 18900 }, { memberId: "c", amountMinor: 0 }], 4900);
    expect(r.totalMinor).toBe(48700);
    expect(r.shares).toEqual([{ memberId: "a", amountMinor: 27350 }, { memberId: "b", amountMinor: 21350 }]);
  });
  it("needs someone with an amount", () => {
    expect(() => splitByItems([{ memberId: "a", amountMinor: 0 }], 100)).toThrow();
    expect(() => splitByItems([{ memberId: "a", amountMinor: -1 }])).toThrow();
  });
});

describe("pay back", () => {
  it("writes the reminder", () => {
    expect(payBackText({ space: "Home", amount: "273,50 Kč", latest: "Pizza night" })).toBe("Home: your part comes to 273,50 Kč (latest: Pizza night). Mark it paid in WeCanWhen once you've sent it.");
    expect(payBackText({ space: "Home", amount: "€5" })).toBe("Home: your part comes to €5. Mark it paid in WeCanWhen once you've sent it.");
  });
});
