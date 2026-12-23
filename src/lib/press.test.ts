import { readdirSync, readFileSync } from "node:fs";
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

describe("the typed names in press.css", () => {
  // `@property` changes what a name means on every page. One of them was nearly `--ink`, which is
  // the app's text colour: every word would have lost it (WCW-220).
  it("mean nothing else anywhere in the app", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css")).map((f) => `src/${f}`);
    const press = readFileSync("src/app/app/press.css", "utf8");
    const names = [...press.matchAll(/@property (--[\w-]+)/g)].map((m) => m[1]);
    expect(names).toContain("--press");
    const clash = names.filter((n) => n !== "--press" && files.some((f) => !f.endsWith("press.css") && new RegExp(`${n}\\s*:`).test(readFileSync(f, "utf8"))));
    expect(clash).toEqual([]);
  });
});
