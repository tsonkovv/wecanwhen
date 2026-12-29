import { describe, expect, it } from "vitest";
import { arc, curve, pillPath } from "./path";

describe("curve", () => {
  it("is the browser's cubic-bezier: ends where it should, known points in between", () => {
    const ease = curve(0.25, 0.1, 0.25, 1); // CSS "ease"
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.8024, 3);
    expect(curve(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 4);
  });
});

describe("arc", () => {
  const from = { x: 200, y: 500, scale: 1 }, to = { x: 40, y: 700, scale: 0.4 };
  const path = arc(from, to, 40);
  it("starts and lands exactly", () => {
    expect(path[0]).toEqual(from);
    expect(path.at(-1)).toEqual(to);
  });
  it("rises before it falls, unlike a straight line", () => {
    expect(Math.min(...path.map((p) => p.y))).toBeLessThan(from.y);
    const middle = path[Math.floor(path.length / 2)]!;
    const straight = from.y + (to.y - from.y) * ((middle.x - from.x) / (to.x - from.x));
    expect(middle.y).toBeLessThan(straight - 20);
  });
  it("goes round to a place straight below, as far aside as asked", () => {
    const down = arc({ x: 50, y: 100, scale: 1 }, { x: 50, y: 400, scale: 1 }, 0, 40);
    expect(Math.max(...down.map((p) => p.x))).toBeCloseTo(90, 0);
    expect(down.at(-1)).toEqual({ x: 50, y: 400, scale: 1 });
  });
  it("goes one way sideways, never back", () => {
    path.slice(1).forEach((p, i) => expect(p.x).toBeLessThanOrEqual(path[i]!.x));
  });
});

describe("pillPath", () => {
  const near = { x: 0, wide: 60 }, far = { x: 150, wide: 70 };
  for (const [name, a, b] of [["to the right", near, far], ["to the left", far, near]] as const) {
    it(`${name}: starts and ends as it is, longer on the way`, () => {
      const path = pillPath(a, b);
      expect(path[0]).toEqual({ ...a, squash: 1 });
      expect(path.at(-1)).toEqual({ ...b, squash: 1 });
      const most = Math.max(...path.map((p) => p.wide));
      expect(most).toBeGreaterThan(80);
      expect(most).toBeLessThanOrEqual(70 + 34);
    });
    it(`${name}: neither edge leaves the way between the two places or turns back`, () => {
      const path = pillPath(a, b);
      const way = Math.sign(b.x - a.x);
      path.slice(1).forEach((p, i) => {
        const was = path[i]!;
        expect((p.x - was.x) * way).toBeGreaterThanOrEqual(-0.001);
        expect((p.x + p.wide - was.x - was.wide) * way).toBeGreaterThanOrEqual(-0.001);
        expect(p.x).toBeGreaterThanOrEqual(Math.min(a.x, b.x) - 0.001);
        expect(p.x + p.wide).toBeLessThanOrEqual(Math.max(a.x + a.wide, b.x + b.wide) + 0.001);
      });
    });
  }
  it("a short step hardly stretches, and staying put doesn't at all", () => {
    expect(Math.max(...pillPath({ x: 0, wide: 40 }, { x: 10, wide: 40 }).map((p) => p.wide))).toBeLessThan(44);
    expect(pillPath(near, near).every((p) => p.wide === near.wide && p.squash === 1)).toBe(true);
  });
});
