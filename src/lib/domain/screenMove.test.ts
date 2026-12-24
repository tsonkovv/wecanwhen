import { describe, expect, it } from "vitest";
import { homeOf, isTab, screenMove, upFrom } from "./screenMove";

describe("how one screen follows another", () => {
  it("changes tabs in place, from anywhere", () => {
    expect(screenMove("/app", "/app/calendar")).toBe("tab");
    expect(screenMove("/app/budget", "/app")).toBe("tab");
    expect(screenMove("/app/you", "/app/budget")).toBe("tab");
    // Tapping another tab from deep inside one is still a tab change, not a step back.
    expect(screenMove("/app/space", "/app/calendar")).toBe("tab");
    expect(screenMove("/app/pro", "/app/calendar")).toBe("tab");
  });
  it("opens a screen from the side, also from another tab", () => {
    expect(screenMove("/app/spaces", "/app/space")).toBe("push");
    expect(screenMove("/app", "/app/space")).toBe("push");
    expect(screenMove("/app/find-time", "/app/paint")).toBe("push");
    expect(screenMove("/app/settings", "/app/pro")).toBe("push");
  });
  it("goes back up the way it came", () => {
    expect(screenMove("/app/space", "/app/spaces")).toBe("pop");
    expect(screenMove("/app/paint", "/app/find-time")).toBe("pop");
    expect(screenMove("/app/paint", "/app/calendar")).toBe("pop");
    expect(screenMove("/app/notifications", "/app/settings")).toBe("pop");
    // Your profile and settings open from the button on Today (WCW-222), so closing them leads back there.
    expect(screenMove("/app/you", "/app")).toBe("pop");
    expect(screenMove("/app/settings", "/app/you")).toBe("pop");
  });
  it("copes with a trailing slash and a screen it doesn't know", () => {
    expect(screenMove("/app/space/", "/app/spaces/")).toBe("pop");
    expect(screenMove("/app", "/app/something-new")).toBe("push");
    expect(screenMove("/app/something-new", "/app/budget")).toBe("tab");
  });

  it("knows the four tabs", () => {
    expect(["/app", "/app/calendar", "/app/spaces", "/app/budget"].every(isTab)).toBe(true);
    expect(isTab("/app/you")).toBe(false);
  });
  it("opens your profile and settings from Today", () => {
    expect(screenMove("/app", "/app/you")).toBe("push");
    expect(screenMove("/app/you", "/app/settings")).toBe("push");
    expect(homeOf("/app/settings")).toBe("/app");
  });
  it("leads one screen up, not all the way to the tab", () => {
    expect(upFrom("/app/settings")).toBe("/app/you");
    expect(upFrom("/app/notifications/")).toBe("/app/you");
    expect(upFrom("/app/you")).toBe("/app");
    expect(upFrom("/app/paint")).toBe("/app/calendar");
    expect(upFrom("/app/something-new")).toBe("/app");
  });
});
