import { describe, expect, it } from "vitest";
import { timelineStarts } from "./timelineStarts";
import { rotationById } from "./domain/rotation";
import { WORK_IDS } from "./aboutYou";

describe("timelineStarts", () => {
  it("offers what fits the work answer from setup", () => {
    expect(timelineStarts("days").starts.map((s) => s.rotation)).toEqual(["office"]);
    expect(timelineStarts("nights").starts.every((s) => /night/.test(s.rotation))).toBe(true);
    expect(timelineStarts("shifts").starts.map((s) => s.rotation)).not.toContain("office");
    expect(timelineStarts("varies").starts).toEqual([]);
    expect(timelineStarts(null).starts[0].rotation).toBe("office");
  });

  it("every pattern is a real rotation and every answer has a way out", () => {
    for (const w of [...WORK_IDS, null]) {
      const t = timelineStarts(w);
      expect(t.other.length).toBeGreaterThan(0);
      expect(t.hint.length).toBeGreaterThan(0);
      for (const s of t.starts) expect(rotationById(s.rotation), s.rotation).toBeDefined();
    }
  });
});
