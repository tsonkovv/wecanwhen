import { describe, expect, it } from "vitest";
import { pressDepth } from "./press";

const pixels = (w: number) => w * (1 - pressDepth(w));

describe("how deep a press goes", () => {
  it("takes about the same few pixels off any width", () => {
    expect(pixels(44)).toBeGreaterThan(3);
    expect(pixels(44)).toBeLessThan(4);
    expect(pixels(120)).toBeLessThan(5);
    expect(pixels(340)).toBeLessThan(7);
    // A wide desktop card doesn't sink further than a phone's.
    expect(pixels(900)).toBeLessThan(7.5);
  });
  it("never shrinks something tiny out of shape, or anything it can't measure", () => {
    expect(pressDepth(12)).toBe(0.88);
    expect(pressDepth(0)).toBe(0.97);
    expect(pressDepth(Number.NaN)).toBe(0.97);
  });
});
