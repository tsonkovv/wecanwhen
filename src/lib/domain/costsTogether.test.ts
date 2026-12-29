import { describe, expect, it } from "vitest";
import { affordable, costsTogetherOn, hourRecap, planWithoutCost, toThank, wereThere, whoseTurn } from "./costsTogether";
import { balances, splitEqually } from "./money";

const A = "a", R = "r", S = "s";
let n = 0;
const cost = (paidBy: string, date: string, more: object = {}) => ({ id: `c${++n}`, spaceId: "h", paidBy, currency: "CZK" as const, totalMinor: 64000, date, shares: [{ memberId: paidBy, amountMinor: 64000 }], ...more });
const treat = (paidBy: string, date: string) => cost(paidBy, date, { treat: true });
const at = (iso: string) => new Date(iso).getTime();
const plan = (id: string, from: string, to: string, more: object = {}) => ({ id, spaceId: "h", title: id, start: at(from), end: at(to), ...more });

describe("the switch", () => {
  it("is off unless it says beta", () => {
    expect(costsTogetherOn(undefined)).toBe(false);
    expect(costsTogetherOn("true")).toBe(false);
    expect(costsTogetherOn(" Beta ")).toBe(true);
  });
});

describe("whose turn", () => {
  it("says nothing before anyone has treated, or alone", () => {
    expect(whoseTurn([cost(A, "2026-12-01")], [A, R])).toBeNull();
    expect(whoseTurn([treat(A, "2026-12-01")], [A])).toBeNull();
  });
  it("is whoever treated less", () => {
    expect(whoseTurn([treat(A, "2026-12-01")], [A, R])).toBe(R);
    expect(whoseTurn([treat(A, "2026-12-03"), treat(R, "2026-12-02"), treat(R, "2026-12-01")], [A, R])).toBe(A);
  });
  it("on a tie, is whoever treated longest ago", () => {
    expect(whoseTurn([treat(A, "2026-12-01"), treat(R, "2026-12-02")], [A, R])).toBe(A);
    expect(whoseTurn([treat(A, "2026-12-02"), treat(R, "2026-12-02")], [A, R])).toBe(R); // same day: first in the list is newer
  });
  it("forgets beyond the last six and people who left", () => {
    const old = Array.from({ length: 9 }, (_, i) => treat(A, `2026-01-0${i + 1}`));
    const recent = Array.from({ length: 6 }, (_, i) => treat(R, `2026-12-0${i + 1}`));
    expect(whoseTurn([...old, ...recent], [A, R])).toBe(A);
    expect(whoseTurn([treat("gone", "2026-12-01")], [A, R])).toBeNull();
  });
  it("offers someone who never treated in a group", () => {
    expect(whoseTurn([treat(A, "2026-12-01"), treat(R, "2026-12-02")], [A, R, S])).toBe(S);
  });
});

describe("the split nobody types", () => {
  it("takes who was there from the plan", () => {
    expect(wereThere({ a: "going", r: "going", s: "no" }, [A, R, S])).toEqual([A, R]);
    expect(wereThere({ s: "no" }, [A, R, S])).toEqual([A, R]);
    expect(wereThere(undefined, [A, R])).toEqual([A, R]);
    expect(wereThere({ a: "no", r: "no" }, [A, R])).toEqual([A, R]);
    // Sam is a name nobody has joined as: Sam can't say Going, so no answer leaves Sam in. Rae could have answered (WCW-256).
    expect(wereThere({ a: "going" }, [A, R, S], [S])).toEqual([A, S]);
    expect(wereThere({ a: "going", s: "no" }, [A, R, S], [S])).toEqual([A]);
    expect(wereThere({ a: "no" }, [A, R, S], [S])).toEqual([R, S]);
  });
  it("a treat never moves the balance", () => {
    const b = balances("CZK", [treat(A, "2026-12-01")], []);
    expect([...b.values()].every((v) => v === 0)).toBe(true);
  });
  it("splits 901 Kč between three to the last haléř", () => {
    const shares = splitEqually(90100, [A, R, S]);
    expect(shares.reduce((x, y) => x + y.amountMinor, 0)).toBe(90100);
    expect(Math.max(...shares.map((x) => x.amountMinor)) - Math.min(...shares.map((x) => x.amountMinor))).toBeLessThanOrEqual(1);
  });
  it("asks about the newest plan of the last three days with no cost", () => {
    const now = at("2026-12-20T12:00");
    const old = plan("old", "2026-12-10T18:00", "2026-12-10T20:00"), a = plan("a", "2026-12-18T18:00", "2026-12-18T20:00"), b = plan("b", "2026-12-19T18:00", "2026-12-19T20:00"), next = plan("n", "2026-12-21T18:00", "2026-12-21T20:00");
    expect(planWithoutCost([old, a, b, next], [], "h", now)?.id).toBe("b");
    expect(planWithoutCost([old, a, b, next], [cost(A, "2026-12-19", { eventId: "b" })], "h", now)?.id).toBe("a");
    expect(planWithoutCost([old, next], [], "h", now)).toBeNull();
  });
});

describe("thanks", () => {
  const members = () => [A, R];
  it("only for what someone else covered, this week, once", () => {
    const t = treat(A, "2026-12-18");
    expect(toThank([t], R, "2026-12-20", members)?.id).toBe(t.id);
    expect(toThank([t], A, "2026-12-20", members)).toBeNull();
    expect(toThank([{ ...t, thanks: [R] }], R, "2026-12-20", members)).toBeNull();
    expect(toThank([t], R, "2026-12-30", members)).toBeNull();
  });
  it("not for a cost of their own, or a plan I wasn't at", () => {
    expect(toThank([cost(A, "2026-12-18")], R, "2026-12-20", members)).toBeNull();
    expect(toThank([cost(A, "2026-12-18", { eventId: "p" })], R, "2026-12-20", members)).toBeNull();
    expect(toThank([cost(A, "2026-12-18", { eventId: "p", shares: splitEqually(64000, [A, R]) })], R, "2026-12-20", members)).not.toBeNull();
  });
});

describe("ideas you can afford", () => {
  const w = { start: at("2026-12-27T14:00"), end: at("2026-12-27T18:00") };
  it("free means free", () => expect(affordable(w, 0, "CZK", 2).every((i) => i.price === 0)).toBe(true));
  it("never goes over the money or the time", () => {
    for (const cap of [0, 300, 1000]) for (const people of [2, 3, 5]) for (const i of affordable(w, cap, "CZK", people, 99)) {
      expect(i.price).toBeLessThanOrEqual((cap / 2) * people);
      expect(i.hours).toBeLessThanOrEqual(4);
    }
    expect(affordable({ start: w.start, end: w.start + 3_600_000 }, 1000, "CZK", 2, 99).every((i) => i.hours === 1)).toBe(true);
  });
  it("no evening ideas at two, no daytime ideas at nine", () => {
    expect(affordable({ start: at("2026-12-27T14:00"), end: at("2026-12-27T17:00") }, 1000, "CZK", 2, 99).some((i) => i.when === "evening" || i.when === "morning")).toBe(false);
    expect(affordable({ start: at("2026-12-27T09:00"), end: at("2026-12-27T11:00") }, 1000, "CZK", 2, 99).some((i) => i.when === "morning")).toBe(true);
    expect(affordable({ start: at("2026-12-27T21:00"), end: at("2026-12-27T23:00") }, 1000, "CZK", 2, 99).some((i) => i.when === "day")).toBe(false);
  });
});

describe("what an hour together cost", () => {
  const now = at("2026-12-28T12:00");
  const walk = plan("walk", "2026-12-06T10:00", "2026-12-06T13:00"), ramen = plan("ramen", "2026-12-16T18:00", "2026-12-16T20:00");
  it("divides plan money by plan hours; rent never counts", () => {
    const r = hourRecap([walk, ramen], [cost(A, "2026-12-16", { eventId: "ramen", totalMinor: 90000 }), cost(A, "2026-12-01", { totalMinor: 2_000_000 })], "h", "2026-12", now)!;
    expect([r.hours, r.minor, r.perHourMinor]).toEqual([5, 90000, 18000]);
    expect(r.rows.map((x) => x.id)).toEqual(["walk", "ramen"]);
  });
  it("leaves out plans that didn't happen, other months and other currencies", () => {
    const c = cost(A, "2026-12-16", { eventId: "ramen", totalMinor: 90000 });
    expect(hourRecap([walk, ramen], [c], "h", "2026-12", now, (id) => id === "walk")!.hours).toBe(2);
    expect(hourRecap([walk, ramen], [c], "h", "2026-11", now)).toBeNull();
    const euro = hourRecap([walk, ramen], [c, { ...cost(A, "2026-12-16", { eventId: "ramen" }), id: "c2" }, { ...cost(A, "2026-12-06", { eventId: "walk" }), currency: "EUR" as const }], "h", "2026-12", now)!;
    expect(euro.rows.map((x) => x.id)).toEqual(["ramen"]);
  });
  it("needs a cost to divide", () => expect(hourRecap([walk], [], "h", "2026-12", now)).toBeNull());
});
