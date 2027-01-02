import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND_MARK, BRAND_MARK_RATIO, brandMarkSrc } from "./brandMark";

describe("the mark our pictures carry", () => {
  const file = readFileSync("public/brand/mark.svg", "utf8").trimEnd();
  it("is the official file, letter for letter", () => expect(BRAND_MARK).toBe(file));
  it("has the shape of the file, and only a size is added to draw it", () => {
    const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(file)!;
    expect(BRAND_MARK_RATIO).toBe(+w / +h);
    expect(decodeURIComponent(brandMarkSrc().slice("data:image/svg+xml,".length)).replace(' width="480" height="400"', "")).toBe(file);
  });
});
