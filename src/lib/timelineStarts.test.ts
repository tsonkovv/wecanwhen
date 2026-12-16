import { describe, expect, it } from "vitest";
import { START_CHOICES, primaryStart } from "./timelineStarts";
import { rotationById } from "./domain/rotation";
import { WORK_IDS } from "./aboutYou";

describe("timeline start", () => {
  it("every choice either fills a real rotation or opens painting, and draws a whole week", () => {
    for (const c of START_CHOICES) {
      expect(c.week).toHaveLength(7);
      expect(!!c.rotation !== !!c.href, c.id).toBe(true);
      if (c.rotation) expect(rotationById(c.rotation), c.rotation).toBeDefined();
    }
  });
  it("the setup answer picks the choice that stands out", () => {
    expect(primaryStart("nights")).toBe("nights");
    expect(primaryStart("shifts")).toBe("shifts");
    expect(primaryStart("none")).toBe("varies");
    expect(primaryStart(null)).toBe("days");
    for (const w of WORK_IDS) expect(START_CHOICES.map((c) => c.id)).toContain(primaryStart(w));
  });
});
