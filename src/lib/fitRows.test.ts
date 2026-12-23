import { describe, expect, it } from "vitest";
import { leftOut, type Placed } from "./fitRows";

/** Lays chips out like a wrapping row does. */
function wrap(widths: number[], width: number, gap = 8): Placed[] {
  let left = 0, top = 0;
  return widths.map((w) => {
    if (left > 0 && left + w > width) { left = 0; top += 44; }
    const at = { top, left, width: w };
    left += w + gap;
    return at;
  });
}
const kept = (widths: number[], rows: number, pinLast = false, width = 300) => {
  const out = leftOut(wrap(widths, width), { width, gap: 8 }, rows, pinLast);
  return widths.filter((_, i) => !out[i]);
};

describe("leftOut", () => {
  it("keeps everything that fits", () => {
    expect(kept([90, 90, 90], 1)).toEqual([90, 90, 90]);
    expect(kept([90, 90, 90, 90, 90], 2)).toEqual([90, 90, 90, 90, 90]);
  });
  it("leaves out what would start another row", () => {
    expect(kept([90, 90, 90, 91, 92], 1)).toEqual([90, 90, 90]);
    expect(kept([140, 141, 142, 143, 144], 2)).toEqual([140, 141, 142, 143]);
  });
  it("always shows the first, even one wider than the row", () => {
    expect(kept([400, 90], 1)).toEqual([400]);
    expect(kept([400, 90, 44], 1, true)).toEqual([400, 44]);
  });
  it("keeps a pinned last one, behind the ideas that leave room for it", () => {
    expect(kept([90, 91, 92, 93, 44], 1, true)).toEqual([90, 91, 44]);
    expect(kept([90, 60, 50, 93, 44], 1, true)).toEqual([90, 60, 50, 44]);
    expect(kept([90, 91, 92, 93, 94, 95, 44], 2, true)).toEqual([90, 91, 92, 93, 94, 44]);
  });
  it("says the same as hiding them one by one", () => {
    const lines = (at: Placed[]) => new Set(at.map((a) => a.top)).size;
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 400; n++) {
      const widths = Array.from({ length: 1 + Math.floor(next() * 9) }, () => 40 + Math.floor(next() * 160));
      const rows = 1 + Math.floor(next() * 2), pin = next() > 0.5 && widths.length > 1;
      const left = [...widths.keys()];
      for (let i = widths.length - (pin ? 2 : 1); i > 0 && lines(wrap(left.map((k) => widths[k]), 300)) > rows; i--) left.splice(left.indexOf(i), 1);
      const out = leftOut(wrap(widths, 300), { width: 300, gap: 8 }, rows, pin);
      expect([...widths.keys()].filter((i) => !out[i])).toEqual(left);
    }
  });
});
