import { describe, expect, it } from "vitest";
import { proStatusLine, type ProLine } from "./proStatusLine";

const now = new Date(2026, 11, 15, 10).getTime(); // Tuesday 15 Dec 2026
const iso = (y: number, m: number, d: number) => new Date(y, m, d, 12).toISOString();
const sub: ProLine = { kind: "subscription", payer: "Ana", you_pay: false, ends_at: iso(2027, 0, 19), renews: true };

describe("proStatusLine", () => {
  it("says who pays and when it renews", () => {
    expect(proStatusLine(sub, now, "en-GB")).toBe("Pro · paid by Ana · renews 19 Jan");
  });
  it("tells the payer it is theirs", () => {
    expect(proStatusLine({ ...sub, you_pay: true }, now, "en-GB")).toBe("Pro · you pay · renews 19 Jan");
  });
  it("after cancelling: until the date, then Free", () => {
    expect(proStatusLine({ ...sub, renews: false }, now, "en-GB")).toBe("Pro until 19 Jan, then Free · paid by Ana");
  });
  it("lifetime has no date", () => {
    expect(proStatusLine({ kind: "lifetime", payer: "Ana", you_pay: false, ends_at: null, renews: false }, now, "en-GB")).toBe("Lifetime Pro · paid by Ana");
  });
  it("a trial ending this week names the weekday", () => {
    expect(proStatusLine({ kind: "trial", payer: null, you_pay: false, ends_at: iso(2026, 11, 19), renews: false }, now, "en-GB")).toBe("Free Pro trial · ends Sat");
  });
  it("a payer who left the space is not named", () => {
    expect(proStatusLine({ ...sub, payer: null }, now, "en-GB")).toBe("Pro · renews 19 Jan");
  });
  it("comp and nothing", () => {
    expect(proStatusLine({ kind: "comp", payer: null, you_pay: false, ends_at: null, renews: false }, now, "en-GB")).toBe("Pro, on us");
    expect(proStatusLine({ kind: "gift", payer: null, you_pay: false, ends_at: null, renews: false }, now, "en-GB")).toBe("Lifetime Pro, a gift");
    expect(proStatusLine({ kind: "gift", payer: null, you_pay: false, ends_at: "2027-12-19T10:00:00Z", renews: false }, now, "en-GB")).toMatch(/^Pro, a gift · until 19 Dec/);
    expect(proStatusLine(null, now)).toBeNull();
  });
});
