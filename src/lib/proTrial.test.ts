import { afterEach, describe, expect, it } from "vitest";
import { experimentState, isTrialSpace, resetProTrial, setExperimentState } from "./proTrial";

const DAY = 86_400_000;
const base = { enabled: true, variant: "trial" as const, trial_days: 14, paid_pro: false, can_start_trial: false };

describe("proTrial store", () => {
  afterEach(resetProTrial);
  it("is empty by default", () => expect(isTrialSpace("a")).toBe(false));
  it("reports a running trial and not an ended one", () => {
    const now = Date.now();
    setExperimentState({ ...base, space_id: "a", trial: { started_at: new Date(now - DAY).toISOString(), ends_at: new Date(now + 13 * DAY).toISOString(), active: true } });
    setExperimentState({ ...base, space_id: "b", trial: { started_at: new Date(now - 20 * DAY).toISOString(), ends_at: new Date(now - 6 * DAY).toISOString(), active: false } });
    expect(isTrialSpace("a")).toBe(true);
    expect(isTrialSpace("b")).toBe(false);
    expect(experimentState("b")?.variant).toBe("trial");
  });
});
