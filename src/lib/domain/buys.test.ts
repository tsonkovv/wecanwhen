import { describe, expect, it } from "vitest";
import { MAX_REMEMBERED, remember, suggest } from "./buys";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1);

describe("grocery suggestions", () => {
  it("ranks by how often, skips what is on the list, merges case", () => {
    let h = remember({}, ["Milk", "bread"], T0);
    h = remember(h, ["milk", "Eggs"], T0 + DAY);
    h = remember(h, ["Milk"], T0 + 2 * DAY);
    expect(h.milk).toEqual({ title: "Milk", n: 3, last: T0 + 2 * DAY });
    expect(suggest(h, [], T0 + 3 * DAY)[0]).toBe("Milk");
    expect(suggest(h, ["MILK "], T0 + 3 * DAY)).not.toContain("Milk");
  });
  it("one-offs fade after a week, habits stay", () => {
    let h = remember({}, ["Candles", "Milk"], T0);
    h = remember(h, ["Milk"], T0 + DAY);
    expect(suggest(h, [], T0 + 2 * DAY)).toEqual(["Milk", "Candles"]);
    expect(suggest(h, [], T0 + 10 * DAY)).toEqual(["Milk"]);
  });
  it("forgets the weakest past the cap", () => {
    let h = remember({}, ["Milk", "Milk"], T0 + 50 * DAY);
    h = remember(h, Array.from({ length: MAX_REMEMBERED + 5 }, (_, i) => `item ${i}`), T0);
    expect(Object.keys(h)).toHaveLength(MAX_REMEMBERED);
    expect(h.milk.n).toBe(2);
  });
  it("ignores blanks and very long lines", () => {
    expect(remember({}, ["  ", "x".repeat(61)], T0)).toEqual({});
  });
});
