import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TOGETHER_STEPS } from "./togetherSteps";
import { WAVE1_COUNT_ON, WAVE1_STEPS } from "./waveCount";
import { eventOfStep } from "./posthog";

describe("Wave 1 counts (WCW-259)", () => {
  it("are steps the counter knows, and none of them goes to PostHog", () => {
    for (const s of WAVE1_STEPS) {
      expect(TOGETHER_STEPS).toContain(s);
      expect(eventOfStep(s)).toBeNull();
    }
  });
  it("wait for the founder's yes to the sentence on the privacy page, which follows the same switch", () => {
    expect(WAVE1_COUNT_ON).toBe(false);
    expect(readFileSync("src/app/privacy/page.tsx", "utf8")).toContain("FUNNEL_COUNT_ON && WAVE1_COUNT_ON && (");
  });
});
