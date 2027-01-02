import { describe, expect, it } from "vitest";
import { budgetNotes, categoryKey, categoryOf, categoryScores, costLine, spentByDay, cleanCategories, daysInMonth, joinLines, MAX_LINES, missingPresets, monthScore, OTHER_ID, suggestedPresets, nextMonth, prevMonth, splitByItems, presetNamed, PRESET_NAME, PRESETS, type BudgetExpense } from "./budget";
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
  it("and forward over it", () => {
    expect(nextMonth("2026-12")).toBe("2027-01");
    expect(nextMonth("2026-03")).toBe("2026-04");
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

describe("categories (WCW-082)", () => {
  const cats = [
    { id: "r", name: "Rent", plannedMinor: 600000, preset: "rent" as const },
    { id: "b", name: "Utilities", plannedMinor: 150000, preset: "bills" as const },
    { id: "g", name: "Groceries", plannedMinor: 200000, preset: "groceries" as const },
    { id: "d", name: "Dog", plannedMinor: 30000 },
  ];
  it("reads the category from the cost's title", () => {
    expect(categoryOf("Rent December", cats)).toBe("r");
    expect(categoryOf("Elektřina", cats)).toBe("b");
    expect(categoryOf("Gas bill", cats)).toBe("b");
    expect(categoryOf("Lidl", cats)).toBe("g");
    expect(categoryOf("Dog food", cats)).toBe("d"); // own name first
    expect(categoryOf("Utilities", cats)).toBe("b");
    expect(categoryOf("Shopping", cats)).toBe("g");
    expect(categoryOf("Pizza night", cats)).toBeNull();
    expect(categoryOf("Barbara's gift", cats)).toBeNull();
  });
  it("adds up this month per category with Other last and the usual from history", () => {
    const xs = [
      ex("1", "Rent", "a", 600000, "2026-11-01"), ex("2", "Lidl", "b", 180000, "2026-11-12"),
      ex("3", "Rent", "a", 600000, "2026-12-01"), ex("4", "Albert", "b", 90000, "2026-12-03"), ex("5", "Tesco", "a", 40000, "2026-12-09"),
      ex("6", "Pizza", "b", 50000, "2026-12-10"),
    ];
    const r = categoryScores({ expenses: xs, currency: "CZK", month: "2026-12", categories: cats });
    expect(r.map((c) => [c.name, c.spentMinor, c.usualMinor])).toEqual([
      ["Rent", 600000, 600000], ["Utilities", 0, 0], ["Groceries", 130000, 180000], ["Dog", 0, 0], ["Other", 50000, 0],
    ]);
  });
  it("cleans what was typed", () => {
    const r = cleanCategories([{ id: "1", name: "  Rent ", plannedMinor: 1 }, { id: "2", name: "rent", plannedMinor: 2 }, { id: "3", name: "", plannedMinor: 3 }]);
    expect(r).toEqual([{ id: "1", name: "Rent", plannedMinor: 1 }]);
    expect(() => cleanCategories([{ id: "1", name: "x", plannedMinor: -1 }])).toThrow();
    expect(suggestedPresets("couple")).toEqual(["rent", "bills", "groceries", "eating"]);
  });
});

describe("a category made up while adding a cost (WCW-244)", () => {
  const lines = [
    { id: "g1", name: "Groceries", plannedMinor: 200000, preset: "groceries" as const },
    { id: "d1", name: "Dog", plannedMinor: 30000 },
  ];
  it("comes after the lines there are, with nothing planned for it, and says what a cost remembers of it", () => {
    const r = joinLines(lines, [{ id: "n1", name: "  Garden   tools " }, { id: "n2", name: "Fun", preset: "fun" }]);
    expect(r.lines).toEqual([...lines, { id: "n1", name: "Garden tools", plannedMinor: 0 }, { id: "n2", name: "Fun", plannedMinor: 0, preset: "fun" }]);
    expect(r.keys).toEqual(["n1", "fun"]);
  });
  it("is the line the budget has already when the name says so, whatever the capitals and accents, or when it is the same built-in one", () => {
    const r = joinLines(lines, [{ id: "n1", name: "DÓG" }, { id: "n2", name: "Food", preset: "groceries" }]);
    expect(r).toEqual({ lines, keys: ["d1", "groceries"] });
  });
  it("typed twice is one line", () => {
    const r = joinLines(lines, [{ id: "n1", name: "Garden" }, { id: "n2", name: "garden" }]);
    expect(r.lines.map((c) => c.id)).toEqual(["g1", "d1", "n1"]);
    expect(r.keys).toEqual(["n1", "n1"]);
  });
  it("offers the usual ones the budget doesn't have, those that suit the space first", () => {
    expect(missingPresets(lines, "family")).toEqual(["rent", "bills", "kids", "eating", "transport", "fun"]);
    expect(missingPresets([], "couple").slice(0, 4)).toEqual(suggestedPresets("couple"));
    // one it has under the usual name, typed by hand or renamed to it, isn't offered a second time
    const czech = { fun: "Zábava", groceries: "Potraviny" } as Record<string, string>;
    expect(missingPresets([{ name: "zabava" }, { name: "Potraviny", preset: "eating" }], "family", (p) => czech[p] ?? p)).toEqual(["rent", "bills", "kids", "transport"]);
  });
  it("typed out, a usual one is that one, in the language on screen", () => {
    const czech = { ...PRESET_NAME, fun: "Zábava" };
    expect(presetNamed(" zabava ", PRESETS, (p) => czech[p])).toBe("fun");
    expect(presetNamed("Zahrada", PRESETS, (p) => czech[p])).toBeUndefined();
    // The budget has that one under another name: then this is a new one of its own.
    expect(presetNamed("Zábava", missingPresets([{ preset: "fun" }], "couple"), (p) => czech[p])).toBeUndefined();
  });
  it("without a name is nothing, and a ninth finds no room", () => {
    expect(joinLines(lines, [{ id: "n1", name: "   " }])).toEqual({ lines, keys: [null] });
    const more = Array.from({ length: MAX_LINES - 1 }, (_, i) => ({ id: `n${i}`, name: `Line ${i}` }));
    const r = joinLines(lines, more);
    expect(r.lines).toHaveLength(MAX_LINES);
    expect(r.keys.slice(-2)).toEqual([`n${MAX_LINES - 3}`, null]);
  });
});

describe("the category a person picked for a cost (WCW-227)", () => {
  const cats = [
    { id: "g1", name: "Groceries", plannedMinor: 200000, preset: "groceries" as const },
    { id: "e1", name: "Eating out", plannedMinor: 100000, preset: "eating" as const },
    { id: "d1", name: "Dog", plannedMinor: 30000 },
  ];
  it("goes before what the title says", () => {
    expect(costLine({ title: "Lidl" }, cats)).toBe("g1");
    expect(costLine({ title: "Lidl", category: "eating" }, cats)).toBe("e1");
    expect(costLine({ title: "Lidl", category: "d1" }, cats)).toBe("d1");
  });
  it("stays with a built-in category that was renamed, or set up a second time", () => {
    const again = [{ id: "new", name: "Restaurants", plannedMinor: 5, preset: "eating" as const }];
    expect(costLine({ title: "Birthday", category: categoryKey(cats[1]) }, again)).toBe("new");
    expect(categoryKey(cats[2])).toBe("d1");
  });
  it("keeps a cost under Other when that is where someone put it", () => {
    expect(costLine({ title: "Lidl", category: OTHER_ID }, cats)).toBeNull();
  });
  it("falls back to the title once the category is gone", () => {
    expect(costLine({ title: "Lidl", category: "kids" }, cats)).toBe("g1");
    expect(costLine({ title: "Birthday", category: "kids" }, cats)).toBeNull();
  });
  it("counts in the month's sums", () => {
    const now = [{ ...ex("1", "Lidl", "a", 1000, "2026-12-02"), category: "eating" }, ex("2", "Lidl", "a", 500, "2026-12-03"), { ...ex("3", "Lidl", "a", 70, "2026-12-04"), category: OTHER_ID }];
    const r = categoryScores({ expenses: now, currency: "CZK", month: "2026-12", categories: cats });
    expect(r.map((c) => [c.id, c.spentMinor])).toEqual([["g1", 500], ["e1", 1000], ["d1", 0], [OTHER_ID, 70]]);
  });
});

describe("notes under the headline (WCW-150)", () => {
  const cats = [
    { id: "r", name: "Rent", plannedMinor: 600000, preset: "rent" as const },
    { id: "g", name: "Groceries", plannedMinor: 200000, preset: "groceries" as const },
  ];
  const fixedIds = new Set(["r"]);
  const notes = (xs: BudgetExpense[], day: number, max = 5) =>
    budgetNotes({ expenses: xs, currency: "CZK", month: "2026-12", day, budgetMinor: 800000, cats: categoryScores({ expenses: xs, currency: "CZK", month: "2026-12", categories: cats }), fixedIds, max });

  it("counts spend up to a day", () => {
    const xs = [ex("1", "Lidl", "a", 1000, "2026-12-01"), ex("2", "Lidl", "a", 500, "2026-12-10"), ex("3", "Lidl", "a", 700, "2026-11-30")];
    expect(spentByDay(xs, "CZK", "2026-12", 9)).toBe(1000);
    expect(spentByDay(xs, "CZK", "2026-12", 31)).toBe(1500);
  });
  it("says rent is still to pay and where day-to-day spending ends the month", () => {
    const xs = [ex("1", "Lidl", "a", 100000, "2026-12-02"), ex("2", "Albert", "b", 50000, "2026-12-09")];
    const n = notes(xs, 10);
    expect(n).toContainEqual({ kind: "due", lines: [{ id: "r", minor: 600000 }], minor: 600000 });
    // 1,500 in 10 days → 4,650 over 31 days, plus rent 6,000 = 10,650 against 8,000.
    expect(n).toContainEqual({ kind: "pace", endMinor: 1065000, vsPlanMinor: 265000 });
  });
  it("calls a small gap to plan on plan, and stays quiet in the first days", () => {
    const xs = [ex("1", "Rent", "a", 600000, "2026-12-01"), ex("2", "Lidl", "a", 64000, "2026-12-03"), ex("3", "Lidl", "a", 30000, "2026-12-15")];
    expect(notes(xs, 3).find((x) => x.kind === "pace")).toBeUndefined();
    expect(notes(xs, 15).find((x) => x.kind === "pace")).toEqual({ kind: "pace", endMinor: 794267, vsPlanMinor: 0 });
    expect(notes(xs, 15).find((x) => x.kind === "due")).toBeUndefined();
  });
  it("names the line that went over and costs that match no line, first", () => {
    const xs = [ex("1", "Lidl", "a", 250000, "2026-12-02"), ex("2", "Gift", "a", 700000, "2026-12-03")];
    const n = notes(xs, 4, 2);
    expect(n).toEqual([{ kind: "over-line", id: "g", overMinor: 50000 }, { kind: "unsorted", minor: 700000 }]);
  });
  it("measures them against day-to-day money, not against the rent (WCW-227)", () => {
    const month = (gift: number) => [ex("1", "Rent", "a", 600000, "2026-12-01"), ex("2", "Lidl", "a", 100000, "2026-12-02"), ex("3", "Gift", "a", gift, "2026-12-03")];
    expect(notes(month(40000), 4)).toContainEqual({ kind: "unsorted", minor: 40000 });
    expect(notes(month(20000), 4).find((x) => x.kind === "unsorted")).toBeUndefined();
  });
  it("compares with the same day last month", () => {
    const xs = [ex("1", "Lidl", "a", 100000, "2026-11-05"), ex("2", "Lidl", "a", 900000, "2026-11-25"), ex("3", "Lidl", "a", 40000, "2026-12-04")];
    expect(notes(xs, 6).find((x) => x.kind === "last-month")).toEqual({ kind: "last-month", month: "2026-11", diffMinor: -60000 });
  });
});
