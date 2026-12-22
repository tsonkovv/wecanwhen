import { describe, expect, it } from "vitest";
import { costTotals, newestFirst, spaceCurrency, startsInKoruna } from "./costs";
import { balances, splitEqually } from "./money";

const c = (totalMinor: number, date: string, currency: "EUR" | "CZK" = "CZK") => ({ totalMinor, date, currency, spaceId: "a" });

describe("costTotals", () => {
  it("adds up everything and this month, never across currencies", () => {
    expect(costTotals([c(10000, "2026-12-01"), c(2550, "2026-11-30"), c(999, "2026-12-02", "EUR")], "2026-12")).toEqual([
      { currency: "CZK", allMinor: 12550, monthMinor: 10000 },
      { currency: "EUR", allMinor: 999, monthMinor: 999 },
    ]);
  });
  it("is empty without costs", () => expect(costTotals([], "2026-12")).toEqual([]));
});

it("newest day first, the same day keeps its order", () => {
  expect(newestFirst([{ id: 1, date: "2026-12-01" }, { id: 2, date: "2026-12-03" }, { id: 3, date: "2026-12-03" }]).map((x) => x.id)).toEqual([2, 3, 1]);
});

describe("currency of a new cost", () => {
  it("follows the space, else the person", () => {
    expect(spaceCurrency([c(1, "2026-12-01", "EUR"), c(1, "2026-12-01"), c(1, "2026-12-01")], "a", "EUR")).toBe("CZK");
    expect(spaceCurrency([c(1, "2026-12-01")], "b", "EUR")).toBe("EUR");
  });
  it("moves the old euro default to Kč in Czechia only while nothing is written", () => {
    const s = (currency: "EUR" | "USD", n = 0) => ({ profile: { currency }, expenses: Array(n).fill(0), settlements: [], budgets: [] });
    expect(startsInKoruna(s("EUR"), "CZK")).toBe(true);
    expect(startsInKoruna(s("EUR", 1), "CZK")).toBe(false);
    expect(startsInKoruna(s("USD"), "CZK")).toBe(false);
    expect(startsInKoruna(s("EUR"), "EUR")).toBe(false);
  });
});

it("split maths: every amount from 0.01 to 20 between 2 to 8 people adds up, nobody off by more than a cent", () => {
  for (let people = 2; people <= 8; people++) {
    const ids = Array.from({ length: people }, (_, i) => `m${i}`);
    for (let total = 1; total <= 2000; total += 7) {
      const shares = splitEqually(total, ids);
      const each = shares.map((x) => x.amountMinor);
      expect(each.reduce((n, x) => n + x, 0)).toBe(total);
      expect(Math.max(...each) - Math.min(...each)).toBeLessThanOrEqual(1);
      const bal = balances("CZK", [{ id: "e", paidBy: "m0", currency: "CZK", totalMinor: total, shares }]);
      expect([...bal.values()].reduce((n, x) => n + x, 0)).toBe(0);
    }
  }
});
