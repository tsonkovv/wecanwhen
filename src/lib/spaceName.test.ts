import { describe, expect, it } from "vitest";
import { spaceLabel } from "./spaceName";

describe("spaceLabel", () => {
  it("keeps names people chose", () => {
    expect(spaceLabel({ name: "Us two", kind: "couple" })).toBe("Us two");
    expect(spaceLabel({ name: "Couple", kind: "friends" })).toBe("Couple");
  });
  it("shows an English default through the active language (English here)", () => {
    expect(spaceLabel({ name: "Couple", kind: "couple" })).toBe("Couple");
    expect(spaceLabel({ name: "Home", kind: "household" })).toBe("Home");
  });
});
