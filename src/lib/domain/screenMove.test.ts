import { describe, expect, it } from "vitest";
import { screenMove } from "./screenMove";

describe("how one screen follows another", () => {
  it("changes tabs in place, from anywhere", () => {
    expect(screenMove("/app", "/app/calendar")).toBe("tab");
    expect(screenMove("/app/you", "/app")).toBe("tab");
    // Tapping another tab from deep inside one is still a tab change, not a step back.
    expect(screenMove("/app/space", "/app/calendar")).toBe("tab");
    expect(screenMove("/app/pro", "/app")).toBe("tab");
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
  });
  it("copes with a trailing slash and a screen it doesn't know", () => {
    expect(screenMove("/app/space/", "/app/spaces/")).toBe("pop");
    expect(screenMove("/app", "/app/something-new")).toBe("push");
    expect(screenMove("/app/something-new", "/app/you")).toBe("tab");
  });
});
