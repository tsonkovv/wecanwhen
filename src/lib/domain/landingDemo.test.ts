import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ARM_CTA, ARM_LINK, ARM_SEEN, DEMO_STEPS, PARTNER_FREE, bestBet, demoMode, overlap, pickArm, withArm } from "./landingDemo";
import { TOGETHER_STEPS } from "./togetherSteps";

const pick = (days: number[]) => Array.from({ length: 7 }, (_, i) => days.includes(i));

describe("homepage demo switch and arms (WCW-195)", () => {
  it("defaults to the A/B; off and on are explicit", () => {
    expect(demoMode(undefined)).toBe("ab");
    expect(demoMode("")).toBe("ab");
    expect(demoMode("off")).toBe("off");
    expect(demoMode("FALSE")).toBe("off");
    expect(demoMode("on")).toBe("on");
  });
  it("splits 50/50 in ab, and a forced arm always wins", () => {
    expect(pickArm("ab", 0.1)).toBe("demo");
    expect(pickArm("ab", 0.7)).toBe("control");
    expect(pickArm("off", 0.1)).toBe("control");
    expect(pickArm("on", 0.9)).toBe("demo");
    expect(pickArm("off", 0.1, "demo")).toBe("demo");
    expect(pickArm("on", 0.1, "control")).toBe("control");
    expect(pickArm("ab", 0.1, "nonsense")).toBe("demo");
  });
  it("puts the arm on a /t link without losing its query or hash", () => {
    expect(withArm("/t", "demo")).toBe("/t?ab=demo");
    expect(withArm("/t?from=shifts", "control")).toBe("/t?from=shifts&ab=control");
    expect(withArm("/t?ab=demo#x", "control")).toBe("/t?ab=control#x");
  });
  it("counts only known steps, and every one is in the counter's list and the migration", () => {
    const sql = readFileSync("supabase/migrations/20261220131349_landing_demo.sql", "utf8");
    for (const s of [...DEMO_STEPS, ...Object.values(ARM_SEEN), ...Object.values(ARM_CTA), ...Object.values(ARM_LINK)]) {
      expect(TOGETHER_STEPS).toContain(s);
      expect(sql).toContain(`'${s}'`);
    }
    // The newest counter migration keeps every step that was already allowed (WCW-201 added two more).
    const latest = readFileSync("supabase/migrations/20261221090000_install_after_aha.sql", "utf8");
    for (const s of TOGETHER_STEPS) expect(latest).toContain(`'${s}'`);
  });
});

describe("the example week", () => {
  it("has Thursday free for the partner, so the hook's Thursday evening is reachable", () => {
    expect(PARTNER_FREE[3]).toBe(true);
    expect(bestBet(pick([3]))).toBe(3);
  });
  it("finds the shared evenings, best bet first", () => {
    expect(overlap(pick([1, 3, 4, 5]))).toEqual([1, 3, 5]);
    expect(bestBet(pick([5, 3]))).toBe(3);
  });
  it("says so when there is nothing in common", () => {
    expect(overlap(pick([0, 2, 4, 6]))).toEqual([]);
    expect(bestBet(pick([0]))).toBeNull();
    expect(bestBet(pick([]))).toBeNull();
  });
});
