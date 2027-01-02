import { describe, expect, it } from "vitest";
import { seeded, strokePath } from "./inviteCard";
import { atLocal, stampParts } from "./dates";

describe("invitation card (WCW-066)", () => {
  it("draws the same pen line for the same card, a different one for another", () => {
    expect(strokePath("poll-1")).toBe(strokePath("poll-1"));
    expect(strokePath("poll-1")).not.toBe(strokePath("poll-2"));
    expect(strokePath("x")).toMatch(/^M0\.0 [\d.]+ L.* Z$/);
  });
  it("keeps seeded numbers between 0 and 1", () => {
    const r = seeded("abc");
    for (let i = 0; i < 50; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("splits a date into stamp lines", () => {
    const p = stampParts(atLocal("2026-12-19", "12:00"));
    expect(p.day).toBe("19");
    expect(p.weekday.length).toBeGreaterThan(0);
    expect(p.month).not.toMatch(/\.$/);
  });
});
