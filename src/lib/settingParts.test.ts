import { describe, expect, it } from "vitest";
import { SETTING_PARTS, partHref, partTitle, settingPart } from "./settingParts";

describe("one group of settings at a time (WCW-223)", () => {
  it("opens the group its address names", () => {
    for (const p of SETTING_PARTS) expect(settingPart(new URL(partHref(p), "https://x.test").searchParams.get("show"))).toBe(p);
  });
  it("shows everything when the address names none, or one that doesn't exist", () => {
    expect(settingPart(null)).toBeNull();
    expect(settingPart("")).toBeNull();
    expect(settingPart("toString")).toBeNull();
  });
  it("gives every group a name of its own", () => {
    expect(new Set(SETTING_PARTS.map(partTitle)).size).toBe(SETTING_PARTS.length);
  });
});
