import { afterEach, describe, expect, it, vi } from "vitest";
import { haptic, HAPTICS } from "./prefs";

afterEach(() => vi.unstubAllGlobals());

describe("haptic", () => {
  it("plays the named pattern through the Vibration API (Android)", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate, userAgent: "Android" });
    haptic("success");
    haptic("tap");
    haptic(20);
    expect(vibrate.mock.calls).toEqual([[HAPTICS.success], [HAPTICS.tap], [20]]);
  });
  it("does nothing, and never throws, without the API off iPhone", () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh)" });
    expect(() => haptic("success")).not.toThrow();
  });
  it("respects the Settings switch", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate, userAgent: "Android" });
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ haptics: false }) });
    haptic("tap");
    expect(vibrate).not.toHaveBeenCalled();
  });
});
