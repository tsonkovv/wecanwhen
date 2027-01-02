import { describe, expect, it } from "vitest";
import { foundingOpen, LADDER_ON, LADDER_PRICES, lifetimePrice, offerMoment, perMonth, primaryCurrency, priceLabel, yearlySaving } from "./priceLadder";

describe("price ladder (WCW-D86)", () => {
  it("is on now that live checkout sells the ladder (WCW-124)", () => expect(LADDER_ON).toBe(true));
  it("labels prices", () => {
    expect(priceLabel("EUR", "annual")).toBe("€59.99");
    expect(priceLabel("EUR", "foundingLifetime")).toBe("€149");
    expect(priceLabel("CZK", "annual")).toBe("1 190 Kč");
    expect(priceLabel("CZK", "monthly")).toBe("139 Kč");
  });
  it("spreads a year over twelve months, never cheaper than it is, and saves against twelve monthly payments (WCW-252)", () => {
    expect(perMonth("CZK", 799)).toBe(67);
    expect(perMonth("EUR", 39.99)).toBe(3.34);
    for (const p of Object.values(LADDER_PRICES)) expect(yearlySaving(p.monthly, p.foundingAnnual) + p.foundingAnnual).toBeCloseTo(p.monthly * 12, 2);
    expect(yearlySaving(139, 799)).toBe(869);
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
  it("labels and saves in dollars (WCW-D89)", () => {
    expect(priceLabel("USD", "annual")).toBe("$59.99");
    expect(priceLabel("USD", "foundingLifetime")).toBe("$149");
    expect(yearlySaving(6.99, 39.99)).toBe(43.89);
  });
  it("sells the first 100 lifetime places at the early-bird price", () => {
    expect(lifetimePrice("EUR", 0)).toEqual({ amount: 99, step: "early", leftAtThisPrice: 100 });
    expect(lifetimePrice("CZK", 99)).toEqual({ amount: 1990, step: "early", leftAtThisPrice: 1 });
    expect(lifetimePrice("USD", 100)).toEqual({ amount: 149, step: "founding", leftAtThisPrice: 200 });
    expect(lifetimePrice("CZK", 299).amount).toBe(2990);
    expect(lifetimePrice("EUR", 300).leftAtThisPrice).toBe(0);
  });
  it("leads with koruna in Czech, euro in the euro area, dollars elsewhere", () => {
    expect(primaryCurrency("cs")).toBe("CZK");
    expect(primaryCurrency("en", "CZ")).toBe("CZK");
    expect(primaryCurrency("en", "DE")).toBe("EUR");
    expect(primaryCurrency("pl")).toBe("EUR");
    expect(primaryCurrency("en", "US")).toBe("USD");
    expect(primaryCurrency("en")).toBe("USD");
    expect(primaryCurrency("en", "PL")).toBe("EUR"); // WCW-D97: the whole EU, not only the euro area
    expect(primaryCurrency("en", "GB")).toBe("USD");
    // WCW-190: an EU time zone beats the locale; Czech language still means koruna anywhere.
    expect(primaryCurrency("en", "GB", "Europe/Prague")).toBe("CZK");
    expect(primaryCurrency("en", "US", "Europe/Madrid")).toBe("EUR");
    expect(primaryCurrency("en", "CZ", "Europe/Vienna")).toBe("EUR");
    expect(primaryCurrency("cs", null, "America/Chicago")).toBe("CZK");
    expect(primaryCurrency("en", "GB", "Europe/London")).toBe("USD");
    expect(primaryCurrency("pl", null, "Asia/Tokyo")).toBe("EUR");
  });
});
