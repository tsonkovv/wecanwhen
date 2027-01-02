import { describe, expect, it } from "vitest";
import { weekPictureOn } from "./weekPictureFlag";

describe("the switch of the week's picture", () => {
  it("is on only for \"beta\", however it was typed", () => {
    for (const v of ["beta", " Beta\n", "BETA"]) expect(weekPictureOn(v)).toBe(true);
    for (const v of [undefined, "", "on", "true", "1", "beta2"]) expect(weekPictureOn(v)).toBe(false);
  });
});
