import { describe, expect, it } from "vitest";
import { linkedMoment, trialDays } from "./proCheckout";
import { ENDING_DAYS, pickMoment, freshState, MOMENTS_ON } from "./proMoments";
import type { ProExperimentState } from "./proExperiment";

const now = Date.parse("2026-12-16T12:00:00Z");
const DAY = 86400000;
const base: ProExperimentState = { space_id: "s", enabled: true, variant: "trial", trial_days: 7, paid_pro: false, can_start_trial: false, trial: null };
const running = (dayIndex: number): ProExperimentState => ({
  ...base,
  trial: { started_at: new Date(now - dayIndex * DAY - 3600000).toISOString(), ends_at: new Date(now - dayIndex * DAY - 3600000 + 7 * DAY).toISOString(), active: true },
});

describe("linkedMoment (WCW-142)", () => {
  it("reads only known moments from ?from=", () => {
    expect(linkedMoment("?space=s1&from=trial_ending")).toBe("trial_ending");
    expect(linkedMoment("?from=chip")).toBe("chip");
    expect(linkedMoment("?from=exit")).toBeNull(); // the exit offer is the Pro page's own, never linked
    expect(linkedMoment("?from=<script>")).toBeNull();
    expect(linkedMoment("")).toBeNull();
  });
});

describe("trialDays (WCW-252)", () => {
  const starting = { ...base, can_start_trial: true };
  it("seven whole days, a reminder with two left, Free again on the eighth", () => {
    expect(trialDays(starting, false, now)).toEqual({ days: 7, today: 1, remind: 6, remindAt: now + 5 * DAY, endsAt: now + 7 * DAY, running: false });
  });
  it("while it runs, the server's own end counts", () => {
    const t = trialDays(running(5), false, now)!;
    expect(t).toMatchObject({ today: 6, running: true, endsAt: now - 5 * DAY - 3600000 + 7 * DAY });
    expect(t.remindAt).toBeLessThan(now);
  });
  it("the reminder's day is the day the sheet really opens", () => {
    const opens = (day: number) => pickMoment({
      now, onboarded: true, busy: false, on: MOMENTS_ON, state: freshState(0),
      spaces: [{ id: "s", shared: true, canBuy: true, paid: false, canStartTrial: false, trial: { endsAt: trialDays(running(day - 1), false, now)!.endsAt }, joinedPeople: 2 }],
    })?.moment === "trial_ending";
    expect([1, 2, 3, 4, 5, 6, 7].filter(opens)[0]).toBe(trialDays(starting, false, now)!.remind);
    expect(ENDING_DAYS).toBe(2);
  });
  it("nothing to explain for paid Pro, an ended trial or no trial on offer", () => {
    expect(trialDays(running(1), true, now)).toBeNull();
    expect(trialDays({ ...running(1), paid_pro: true }, false, now)).toBeNull();
    expect(trialDays(running(8), false, now)).toBeNull();
    expect(trialDays(base, false, now)).toBeNull();
    expect(trialDays(null, false, now)).toBeNull();
    expect(trialDays({ ...starting, enabled: false }, false, now)).toBeNull();
    expect(trialDays({ ...starting, variant: "paywall" }, false, now)).toBeNull();
  });
});
