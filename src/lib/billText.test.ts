import { describe, expect, it } from "vitest";
import { billAlt, billLine, billShareText, goesTo, shorterNames, shownParts } from "./billText";
import { billOf, evenOutBill } from "./domain/bill";
import { splitEqually } from "./domain/money";

const people = { me: { id: "me", name: "Alex" }, robin: { id: "robin", name: "Robin Novak" }, sam: { id: "sam", name: "Sam" } };
const dinner = billOf({ title: "Dinner", currency: "EUR", totalMinor: 2500, paidBy: "robin", date: "2026-12-19", shares: splitEqually(2500, ["me", "robin"]) })!;
const trip = evenOutBill("Croatia", "EUR", [{ from: "me", to: "robin", currency: "EUR", amountMinor: 62000 }, { from: "sam", to: "robin", currency: "EUR", amountMinor: 1050 }])!;

describe("billLine", () => {
  it("who paid and between how many", () => {
    expect(billLine(dinner, people)).toBe("Robin Novak paid · split 2 ways");
    expect(billLine(dinner, people, true)).toBe("RN paid · split 2 ways");
  });
  it("whoever sends it without having a name isn't called anything", () => {
    expect(billLine({ ...dinner, paidBy: "me" }, { ...people, me: { id: "me", name: "" } })).toBe("split 2 ways");
  });
  it("one person's part, paid for them: nothing was split", () => {
    const ticket = billOf({ title: "Ticket", currency: "EUR", totalMinor: 2500, paidBy: "robin", date: "2026-12-19", shares: [{ memberId: "me", amountMinor: 2500 }] })!;
    expect(billLine(ticket, people)).toBe("Robin Novak paid");
    expect(billShareText(ticket)).toBe("Ticket: €25. wecanwhen.app/?s=card");
  });
  it("a whole space has no payer: it says what the picture is", () => {
    expect(billLine(trip, people)).toBe("This makes us even");
  });
});

describe("shorterNames", () => {
  it("from the whole name down to the first one, for paper that is narrow", () => {
    expect(shorterNames("Mira Dvořáková")).toEqual(["Mira Dvořáková", "Mira D.", "Mira"]);
    expect(shorterNames("Ana Maria Lopez")).toEqual(["Ana Maria Lopez", "Ana L.", "Ana"]);
    expect(shorterNames("Sam")).toEqual(["Sam"]);
  });
});

describe("shownParts", () => {
  it("names as the space has them, or only initials; one sender without a name is Me", () => {
    expect(shownParts(trip, people)).toEqual([{ from: "Alex", to: "Robin Novak", amount: "€620" }, { from: "Sam", to: "Robin Novak", amount: "€10.50" }]);
    expect(shownParts(trip, people, true).map((x) => `${x.from} ${x.to}`)).toEqual(["A RN", "S RN"]);
    expect(shownParts(dinner, { ...people, me: { id: "me", name: "" } })[0].from).toBe("Me");
  });
});

describe("billShareText", () => {
  it("what it was, what it came to and a tagged link: no name in it, the picture has them", () => {
    expect(billShareText(dinner)).toBe("Dinner: €25, split 2 ways. wecanwhen.app/?s=card");
    expect(billShareText(trip)).toBe("Croatia. This makes us even. wecanwhen.app/?s=card");
  });
});

describe("billAlt", () => {
  it("reads the whole receipt out", () => {
    expect(billAlt(dinner, people)).toBe("Receipt: Dinner, €25. Alex to Robin Novak €12.50.");
    expect(billAlt(trip, people)).toBe("Receipt: Croatia. Alex to Robin Novak €620, Sam to Robin Novak €10.50.");
  });
});

describe("goesTo", () => {
  const of = (totalMinor: number, shares: { memberId: string; amountMinor: number }[]) => goesTo(billOf({ title: "Dinner", currency: "EUR", totalMinor, paidBy: "robin", date: "2026-12-19", shares })!);
  it("one line for what goes to whoever paid: one part, the same part each, or all of it", () => {
    expect(goesTo(dinner)).toBe("€12.50");
    expect(of(3000, splitEqually(3000, ["me", "robin", "sam"]))).toBe("€10 each");
    expect(of(3000, [{ memberId: "me", amountMinor: 1200 }, { memberId: "sam", amountMinor: 800 }, { memberId: "robin", amountMinor: 1000 }])).toBe("€20 in all");
  });
});
