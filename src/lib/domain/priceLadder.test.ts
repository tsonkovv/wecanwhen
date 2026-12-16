import { describe, expect, it } from "vitest";
import { foundingOpen, LADDER_ON, offerMoment, priceLabel, yearlySavingPct } from "./priceLadder";

describe("price ladder (WCW-D86)", () => {
  it("is on: the app shows the D86 prices the website shows (Plamen 2026-12-16)", () => expect(LADDER_ON).toBe(true));
  it("labels prices", () => {
    expect(priceLabel("EUR", "annual")).toBe("€59.99");
    expect(priceLabel("EUR", "foundingLifetime")).toBe("€149");
    expect(priceLabel("CZK", "annual")).toBe("1 190 Kč");
    expect(priceLabel("CZK", "monthly")).toBe("139 Kč");
  });
  it("shows the yearly saving", () => {
    expect(yearlySavingPct("EUR")).toBe(28);
    expect(yearlySavingPct("CZK")).toBe(28);
  });
  it("closes founding offers by date or count", () => {
    const before = new Date("2027-03-31T12:00:00Z");
    expect(foundingOpen("foundingLifetime", 299, before)).toBe(true);
    expect(foundingOpen("foundingLifetime", 300, before)).toBe(false);
    expect(foundingOpen("foundingAnnual", 999, before)).toBe(true);
    expect(foundingOpen("foundingAnnual", 0, new Date("2027-04-01T00:00:00Z"))).toBe(false);
  });
  it("never offers at sign-up, prefers the trial ending", () => {
    expect(offerMoment({ trialDaysLeft: 2, hitFreeCap: true, firstSession: true })).toBeNull();
    expect(offerMoment({ trialDaysLeft: 2, hitFreeCap: true, firstSession: false })).toBe("trial-ending");
    expect(offerMoment({ trialDaysLeft: 5, hitFreeCap: true, firstSession: false })).toBe("cap");
    expect(offerMoment({ trialDaysLeft: null, hitFreeCap: false, firstSession: false })).toBeNull();
  });
});
