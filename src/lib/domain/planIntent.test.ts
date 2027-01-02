import { describe, expect, it } from "vitest";
import { intentFromSearch, intentLabel, isPaidIntent, planStep, proHref } from "./planIntent";
import { isTogetherStep } from "./togetherSteps";

describe("plan intent (WCW-184)", () => {
  it("reads the plan from a link and ignores anything else", () => {
    expect(intentFromSearch("?plan=lifetime")).toBe("lifetime");
    expect(intentFromSearch("?plan=monthly&from=chip")).toBe("monthly");
    expect(intentFromSearch("?plan=foundingAnnual")).toBe("annual");
    expect(intentFromSearch("?plan=founding")).toBe("annual");
    expect(intentFromSearch("?plan=free")).toBe("free");
    expect(intentFromSearch("?plan=gold")).toBeNull();
    expect(intentFromSearch("")).toBeNull();
  });

  it("free is not a paid plan", () => {
    expect(isPaidIntent("free")).toBe(false);
    expect(isPaidIntent("lifetime")).toBe(true);
    expect(isPaidIntent(null)).toBe(false);
  });

  it("links round-trip", () => {
    for (const p of ["monthly", "annual", "lifetime"] as const) expect(intentFromSearch(proHref(p).split("?")[1])).toBe(p);
  });

  it("names the yearly plan by what the server says is open", () => {
    expect(intentLabel("annual", true)).toBe("foundingAnnual");
    expect(intentLabel("annual", false)).toBe("proAnnual");
    expect(intentLabel("lifetime", false)).toBe("foundingLifetime");
    expect(intentLabel("monthly", true)).toBe("proMonthly");
  });

  it("every plan step is a known counter step", () => {
    for (const p of ["free", "monthly", "annual", "lifetime"] as const) expect(isTogetherStep(planStep(p))).toBe(true);
    for (const s of ["pricing_view", "intent_gate", "intent_signup_done", "checkout_view", "intent_checkout_view"]) expect(isTogetherStep(s)).toBe(true);
  });
});
