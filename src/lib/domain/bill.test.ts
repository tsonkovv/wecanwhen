import { describe, expect, it } from "vitest";
import { billOf, evenOutBill, sameBill } from "./bill";
import { splitEqually } from "./money";

const cost = { title: "Dinner", currency: "EUR" as const, totalMinor: 2501, paidBy: "me", date: "2026-12-19", shares: splitEqually(2501, ["me", "robin"]) };

describe("billOf", () => {
  it("two people: the other one's part goes to whoever paid", () => {
    expect(billOf(cost)).toEqual({
      title: "Dinner", currency: "EUR", totalMinor: 2501, date: "2026-12-19", paidBy: "me",
      ownMinor: 1251, ways: 2, rows: [{ from: "robin", to: "me", amountMinor: 1250 }],
    });
  });

  it("by what each had: a row each in the space's order, and nobody who had nothing", () => {
    const bill = billOf({ ...cost, totalMinor: 9000, paidBy: "sam", shares: [{ memberId: "me", amountMinor: 1500 }, { memberId: "robin", amountMinor: 0 }, { memberId: "sam", amountMinor: 3500 }, { memberId: "mira", amountMinor: 4000 }] })!;
    expect(bill.rows).toEqual([{ from: "me", to: "sam", amountMinor: 1500 }, { from: "mira", to: "sam", amountMinor: 4000 }]);
    expect(bill).toMatchObject({ ownMinor: 3500, ways: 3 });
  });

  it("the parts and the payer's own always come to the total", () => {
    for (const [total, people] of [[1, 2], [100, 3], [1000, 7], [99999, 12]] as const) {
      const ids = Array.from({ length: people }, (_, i) => `p${i}`);
      const bill = billOf({ ...cost, totalMinor: total, paidBy: "p0", shares: splitEqually(total, ids) });
      if (bill) expect(bill.rows.reduce((n, r) => n + r.amountMinor, bill.ownMinor)).toBe(total);
    }
  });

  it("someone who paid for the others only has no part of their own", () => {
    expect(billOf({ ...cost, shares: [{ memberId: "robin", amountMinor: 2501 }] })).toMatchObject({ ownMinor: 0, ways: 1, rows: [{ from: "robin", to: "me", amountMinor: 2501 }] });
  });

  it("no receipt where nobody else has a part: a cost of one's own, and a treat, which keeps its price to itself", () => {
    expect(billOf({ ...cost, shares: [{ memberId: "me", amountMinor: 2501 }] })).toBeNull();
    expect(billOf({ ...cost, treat: true })).toBeNull();
    expect(billOf({ ...cost, totalMinor: 0, shares: splitEqually(0, ["me", "robin"]) })).toBeNull();
  });
});

describe("evenOutBill", () => {
  it("a whole space: the payments that even it out, without a total or a payer", () => {
    const rows = [{ from: "robin", to: "me", currency: "CZK" as const, amountMinor: 62000 }, { from: "sam", to: "me", currency: "CZK" as const, amountMinor: 1000 }];
    expect(evenOutBill("Croatia", "CZK", rows)).toEqual({ title: "Croatia", currency: "CZK", ownMinor: 0, ways: 0, rows: [{ from: "robin", to: "me", amountMinor: 62000 }, { from: "sam", to: "me", amountMinor: 1000 }] });
    expect(evenOutBill("Croatia", "CZK", [])).toBeNull();
  });
});

describe("sameBill", () => {
  const cost = { title: "Dinner", currency: "EUR" as const, totalMinor: 3000, paidBy: "me", date: "2026-12-19", shares: [{ memberId: "me", amountMinor: 1000 }, { memberId: "a", amountMinor: 1500 }, { memberId: "b", amountMinor: 500 }] };
  it("is the same whatever order people stand in, and with those who had nothing", () => {
    const [me, a, b] = cost.shares;
    expect(sameBill(billOf(cost), billOf({ ...cost, shares: [b, { memberId: "c", amountMinor: 0 }, a, me] }))).toBe(true);
    expect(sameBill(null, null)).toBe(true);
  });
  it("differs as soon as anything on it does", () => {
    for (const change of [{ title: "Lunch" }, { currency: "CZK" as const }, { totalMinor: 3100 }, { date: "2026-12-20" }, { paidBy: "a" }, { treat: true }, { shares: [{ memberId: "me", amountMinor: 1500 }, { memberId: "a", amountMinor: 1500 }] }]) {
      expect(sameBill(billOf(cost), billOf({ ...cost, ...change })), JSON.stringify(change)).toBe(false);
    }
  });
});
