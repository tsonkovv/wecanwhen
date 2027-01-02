import { describe, expect, it } from "vitest";
import { costTotals, newestFirst, spaceCurrency, splitBetween, standing, startsInKoruna } from "./costs";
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

describe("who a cost is split between until somebody says otherwise (WCW-245)", () => {
  const me = { id: "me", account: true }, typed = { id: "petra" }, joined = { id: "petra-2", account: true };
  it("is everybody, also somebody without an account", () => expect(splitBetween([me, typed, joined], "me", [])).toEqual(["me", "petra", "petra-2"]));
  it("is me and whoever has no place in the account yet, while nobody else is there to see it", () => expect(splitBetween([me, typed], "me", ["petra"])).toEqual(["me", "petra"]));
  it("leaves them out once somebody else is there, who would never see the cost", () => expect(splitBetween([me, joined, typed], "me", ["petra"])).toEqual(["me", "petra-2"]));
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

describe("standing: where everyone is in one currency (WCW-226)", () => {
  const cost = (paidBy: string, totalMinor: number, among: string[], currency: "EUR" | "CZK" = "EUR") =>
    ({ id: "c", paidBy, currency, totalMinor, shares: splitEqually(totalMinor, among) });
  const four = ["me", "noor", "sam", "eli"];

  it("puts the payments that are mine before the ones between others", () => {
    const now = standing("EUR", [cost("noor", 8400, four), cost("me", 800, ["me", "eli"])], [], "me")!;
    expect(now.mine).toBe(-1700);
    expect(now.settled).toBe(false);
    expect(now.payments.map((p) => [p.from, p.to, p.amountMinor])).toEqual([["me", "noor", 1700], ["eli", "noor", 2500], ["sam", "noor", 2100]]);
  });
  it("lists who is ahead first and leaves out who is even", () => {
    const now = standing("EUR", [cost("noor", 6000, ["noor", "sam"]), cost("me", 1000, ["me"])], [], "me")!;
    expect(now.people).toEqual([["noor", 3000], ["sam", -3000]]);
    expect(now.mine).toBe(0);
    expect(now.settled).toBe(false); // I am even, the others aren't
  });
  it("is settled once a payment evens it out", () => {
    const costs = [cost("me", 2000, ["me", "sam"])];
    expect(standing("EUR", costs, [{ from: "sam", to: "me", currency: "EUR", amountMinor: 1000 }], "me")).toMatchObject({ mine: 0, settled: true, payments: [], people: [] });
  });
  it("names the one payment when it is the only one and mine", () => {
    expect(standing("EUR", [cost("me", 2000, ["me", "sam"])], [], "me")!.only).toMatchObject({ from: "sam", to: "me", amountMinor: 1000 });
    // Someone who left the space is still part of a cost: two payments, so none stands alone.
    expect(standing("EUR", [cost("me", 3000, ["me", "sam", "left"])], [], "me")!.only).toBeNull();
    // One payment, but between two others.
    expect(standing("EUR", [cost("noor", 6000, ["noor", "sam"])], [], "me")!.only).toBeNull();
  });
  it("keeps currencies apart", () => {
    expect(standing("CZK", [cost("me", 2000, ["me", "sam"])], [], "me")).toMatchObject({ mine: 0, settled: true });
  });
  it("says nothing about a cost whose shares don't add up", () => {
    expect(standing("EUR", [{ id: "c", paidBy: "me", currency: "EUR", totalMinor: 1000, shares: [{ memberId: "sam", amountMinor: 1 }] }], [], "me")).toBeNull();
  });
});
