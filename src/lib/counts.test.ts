import { describe, expect, it } from "vitest";
import { peopleCount, splitWays } from "./counts";

describe("counted copy", () => {
  it("says person for one and people otherwise", () => {
    expect(peopleCount(1)).toBe("1 person");
    expect(peopleCount(0)).toBe("0 people");
    expect(peopleCount(4)).toBe("4 people");
  });
  it("never says split 1 ways", () => {
    expect(splitWays(1)).toBe("not split");
    expect(splitWays(3)).toBe("split 3 ways");
  });
});
