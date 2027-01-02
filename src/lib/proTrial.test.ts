import { afterEach, describe, expect, it } from "vitest";
import { canBuyPro, experimentState, isTrialSpace, resetProTrial, setExperimentState } from "./proTrial";

const DAY = 86_400_000;
const base = { enabled: true, variant: "trial" as const, trial_days: 7, paid_pro: false, can_start_trial: false };

describe("proTrial store", () => {
  afterEach(resetProTrial);
  it("Pro is offered to whoever can switch it on: the owner, or an admin with the free trial open (WCW-252)", () => {
    expect(canBuyPro({ id: "a", owner: "me" })).toBe(true);
    expect(canBuyPro({ id: "a", owner: "tomas" })).toBe(false);
    setExperimentState({ ...base, space_id: "a", trial: null });
    expect(canBuyPro({ id: "a", owner: "tomas" })).toBe(false);
    setExperimentState({ ...base, space_id: "a", trial: null, can_start_trial: true });
    expect(canBuyPro({ id: "a", owner: "tomas" })).toBe(true);
  });
  it("is empty by default", () => expect(isTrialSpace("a")).toBe(false));
  it("reports a running trial and not an ended one", () => {
    const now = Date.now();
    setExperimentState({ ...base, space_id: "a", trial: { started_at: new Date(now - DAY).toISOString(), ends_at: new Date(now + 6 * DAY).toISOString(), active: true } });
    setExperimentState({ ...base, space_id: "b", trial: { started_at: new Date(now - 10 * DAY).toISOString(), ends_at: new Date(now - 3 * DAY).toISOString(), active: false } });
    expect(isTrialSpace("a")).toBe(true);
    expect(isTrialSpace("b")).toBe(false);
    expect(experimentState("b")?.variant).toBe("trial");
  });
});
