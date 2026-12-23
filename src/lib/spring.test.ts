import { describe, expect, it } from "vitest";
import { resist, springHome, springMs } from "./spring";

describe("a spring that brings something home", () => {
  it("starts where it was let go and ends exactly in place", () => {
    const path = springHome(300);
    expect(path[0]).toBe(300);
    expect(path.at(-1)).toBe(0);
    expect(springMs(path)).toBeLessThan(700);
    expect(springMs(springHome(0))).toBeLessThan(50);
  });
  it("never swings past its place, however hard the flick", () => {
    for (const v of [0, -1, -4, -20]) expect(Math.min(...springHome(300, v))).toBeGreaterThanOrEqual(0);
    for (const v of [0, 1, 4, 20]) expect(Math.max(...springHome(-300, v))).toBeLessThanOrEqual(0);
  });
  it("carries on at the finger's speed", () => {
    const [a, b] = springHome(300, -2);
    // 2 px per ms over the first 16 ms, less a little for the spring taking hold.
    expect((a - b) / 16).toBeGreaterThan(1.5);
    expect((a - b) / 16).toBeLessThan(3);
    const [c, d] = springHome(300, 0);
    expect(a - b).toBeGreaterThan(c - d);
  });
});

describe("pulling past the last page", () => {
  it("follows less than the finger, and less the further it goes", () => {
    expect(resist(40, 340)).toBeLessThan(20);
    expect(resist(200, 340) / 200).toBeLessThan(resist(40, 340) / 40);
    expect(resist(-40, 340)).toBe(-resist(40, 340));
  });
});
