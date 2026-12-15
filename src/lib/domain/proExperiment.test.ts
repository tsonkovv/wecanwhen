import { describe, expect, it } from "vitest";
import { lockedFeatureView, parseExperimentState, trialActive, trialLine, trialPhase, type ProExperimentState } from "./proExperiment";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-15T10:00:00Z");
const trialFrom = (start: number, days = 14) => ({ started_at: new Date(start).toISOString(), ends_at: new Date(start + days * DAY).toISOString(), active: true });
const state = (over: Partial<ProExperimentState> = {}): ProExperimentState => ({
  space_id: "s1", enabled: true, variant: "trial", trial_days: 14, paid_pro: false, can_start_trial: true, trial: null, ...over,
});

describe("trialPhase", () => {
  it("none without a trial", () => expect(trialPhase(null, T0)).toEqual({ phase: "none" }));
  it("active with 14 days left on day one", () => expect(trialPhase(trialFrom(T0), T0)).toMatchObject({ phase: "active", daysLeft: 14 }));
  it("rounds part days up", () => expect(trialPhase(trialFrom(T0), T0 + 10 * DAY + 3600_000)).toMatchObject({ phase: "ending", daysLeft: 4 }));
  it("ending in the last 4 days", () => expect(trialPhase(trialFrom(T0), T0 + 13 * DAY)).toMatchObject({ phase: "ending", daysLeft: 1 }));
  it("ended exactly at ends_at", () => expect(trialPhase(trialFrom(T0), T0 + 14 * DAY).phase).toBe("ended"));
  it("bad dates read as none", () => expect(trialPhase({ started_at: "x", ends_at: "y", active: true }, T0).phase).toBe("none"));
});

describe("lockedFeatureView", () => {
  it("off or missing state shows the plain paywall", () => {
    expect(lockedFeatureView(null, false, T0)).toBe("paywall");
    expect(lockedFeatureView(state({ enabled: false }), false, T0)).toBe("paywall");
  });
  it("paid Pro opens", () => expect(lockedFeatureView(state(), true, T0)).toBe("open"));
  it("trial group owner gets the offer", () => expect(lockedFeatureView(state(), false, T0)).toBe("trial_offer"));
  it("paywall group gets the paywall", () => expect(lockedFeatureView(state({ variant: "paywall", can_start_trial: false }), false, T0)).toBe("paywall"));
  it("member who can't start sees the paywall", () => expect(lockedFeatureView(state({ can_start_trial: false }), false, T0)).toBe("paywall"));
  it("running trial opens, ended trial falls back to paywall (no second trial)", () => {
    const s = state({ can_start_trial: false, trial: trialFrom(T0) });
    expect(lockedFeatureView(s, false, T0 + DAY)).toBe("open");
    expect(trialActive(s, T0 + DAY)).toBe(true);
    expect(lockedFeatureView(s, false, T0 + 15 * DAY)).toBe("paywall");
    expect(trialActive(s, T0 + 15 * DAY)).toBe(false);
  });
  it("trial still counts after the experiment is switched off", () =>
    expect(lockedFeatureView(state({ enabled: false, can_start_trial: false, trial: trialFrom(T0) }), false, T0 + DAY)).toBe("open"));
});

describe("trialLine", () => {
  const s = state({ can_start_trial: false, trial: trialFrom(T0) });
  it("quiet while plenty of days are left", () => expect(trialLine(s, false, T0 + DAY)).toBeNull());
  it("counts down near the end", () => expect(trialLine(s, false, T0 + 11 * DAY)?.text).toBe("3 days of Pro left."));
  it("says last day", () => expect(trialLine(s, false, T0 + 13.5 * DAY)?.text).toBe("Last day of Pro."));
  it("reassures after it ends, for a week", () => {
    expect(trialLine(s, false, T0 + 15 * DAY)?.text).toBe("Your Pro trial ended. Everything you made is still here.");
    expect(trialLine(s, false, T0 + 22 * DAY)).toBeNull();
  });
  it("silent once they pay", () => expect(trialLine(s, true, T0 + 11 * DAY)).toBeNull());
});

describe("parseExperimentState", () => {
  it("accepts the server shape", () => {
    const p = parseExperimentState({ space_id: "s1", enabled: true, variant: "trial", trial_days: 14, paid_pro: false, can_start_trial: true, trial: null });
    expect(p).toEqual(state());
  });
  it("rejects junk and unknown variants", () => {
    expect(parseExperimentState(null)).toBeNull();
    expect(parseExperimentState({ enabled: true })).toBeNull();
    expect(parseExperimentState({ space_id: "s1", enabled: true, variant: "evil" })?.variant).toBeNull();
  });
});
