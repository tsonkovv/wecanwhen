import { describe, expect, it } from "vitest";
import { countOf, withCount } from "./qty";

describe("countOf", () => {
  it("reads a leading count, 1 without one", () => {
    expect(countOf("eggs")).toBe(1);
    expect(countOf("6 eggs")).toBe(6);
    expect(countOf("2x milk")).toBe(2);
    expect(countOf("3 ks rohlík")).toBe(3);
  });
  it("weights and volumes are not counts", () => {
    expect(countOf("500 g flour")).toBeNull();
    expect(countOf("1.5 l water")).toBeNull();
  });
  it("a number that is the whole name is not a count", () => {
    expect(countOf("7up")).toBe(1);
  });
});

describe("withCount", () => {
  it("sets, replaces and drops the count", () => {
    expect(withCount("eggs", 6)).toBe("6 eggs");
    expect(withCount("6 eggs", 7)).toBe("7 eggs");
    expect(withCount("2x milk", 1)).toBe("milk");
    expect(withCount("eggs", 0)).toBe("eggs");
    expect(withCount("eggs", 500)).toBe("99 eggs");
  });
});
