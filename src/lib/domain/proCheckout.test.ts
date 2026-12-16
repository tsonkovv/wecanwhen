import { describe, expect, it } from "vitest";
import { linkedMoment, trialTimeline } from "./proCheckout";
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

describe("trialTimeline (WCW-142)", () => {
  it("on day 1: Pro on now, reminder on day 5, Free on day 7", () => {
    const t = trialTimeline(running(0), false, now)!;
    expect(t.today).toBe(1);
    expect(t.steps.map((s) => [s.kind, s.day, s.status])).toEqual([["on", 1, "current"], ["remind", 5, "next"], ["free", 7, "next"]]);
  });
  it("from day 5 the reminder step is current", () => {
    const t = trialTimeline(running(5), false, now)!;
    expect(t.today).toBe(6);
    expect(t.steps.map((s) => s.status)).toEqual(["done", "current", "next"]);
  });
  it("before a trial starts, today is day 1", () => {
    expect(trialTimeline({ ...base, can_start_trial: true }, false, now)?.today).toBe(1);
  });
  it("nothing to explain for paid Pro, an ended trial or no trial on offer", () => {
    expect(trialTimeline(running(1), true, now)).toBeNull();
    expect(trialTimeline({ ...running(1), paid_pro: true }, false, now)).toBeNull();
    expect(trialTimeline(running(8), false, now)).toBeNull();
    expect(trialTimeline(base, false, now)).toBeNull();
    expect(trialTimeline(null, false, now)).toBeNull();
  });
});
