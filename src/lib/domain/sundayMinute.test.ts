import { describe, expect, it } from "vitest";
import { plansAhead, sundayStep } from "./sundayMinute";

const base = { today: "2026-12-20", weekday: 0, pref: true as boolean | null, done: null as string | null, hasCompany: true, hadPlan: true, plansAhead: 0 };

describe("Sunday minute", () => {
  it("only on Sundays, only with company, never after a no", () => {
    expect(sundayStep({ ...base, weekday: 3 })).toBeNull();
    expect(sundayStep({ ...base, hasCompany: false })).toBeNull();
    expect(sundayStep({ ...base, pref: false })).toBeNull();
  });
  it("offers first, then asks to pick one plan, then steps aside", () => {
    expect(sundayStep({ ...base, pref: null })).toBe("offer");
    expect(sundayStep(base)).toBe("pick");
    expect(sundayStep({ ...base, plansAhead: 1 })).toBe("set");
    expect(sundayStep({ ...base, done: "2026-12-20" })).toBeNull();
    expect(sundayStep({ ...base, done: "2026-12-13" })).toBe("pick");
  });
  it("is offered only after a first plan together; a yes given before stays (WCW-252)", () => {
    expect(sundayStep({ ...base, pref: null, hadPlan: false })).toBeNull();
    expect(sundayStep({ ...base, hadPlan: false })).toBe("pick");
  });
  it("counts shared plans in the coming week", () => {
    const from = Date.UTC(2026, 11, 21);
    const plans = [{ spaceId: "s", start: from + 3600e3 }, { spaceId: "me", start: from }, { spaceId: "s", start: from + 8 * 86400e3 }];
    expect(plansAhead(plans, new Set(["s"]), from)).toHaveLength(1);
  });
});
