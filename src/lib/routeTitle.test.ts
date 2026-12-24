import { describe, expect, it } from "vitest";
import { fullTitle, routeTitle } from "./routeTitle";

describe("routeTitle (funnel brief P2: a title per screen)", () => {
  it("names sign-up and setup for what they are, not Today", () => {
    expect(routeTitle("/app", true)).toBe("Welcome to WeCanWhen");
    expect(routeTitle("/app/calendar", true)).toBe("Welcome to WeCanWhen");
    expect(fullTitle(routeTitle("/app", true))).toBe("Welcome to WeCanWhen");
  });
  it("gives each screen its own title, trailing slash or not", () => {
    expect(routeTitle("/app")).toBe("Today");
    expect(routeTitle("/app/")).toBe("Today");
    expect(routeTitle("/app/find-time/")).toBe("Find time");
    expect(routeTitle("/app/space")).toBe("Space");
    expect(routeTitle("/app/spaces")).toBe("Spaces");
    expect(routeTitle("/app/join")).toBe("Join a shared space");
    expect(routeTitle("/app/budget")).toBe("Budget");
    expect(routeTitle("/app/reminders")).toBe("Don’t forget");
    // Your profile and every setting are one place now (WCW-223).
    expect(fullTitle(routeTitle("/app/you"))).toBe("Settings · WeCanWhen");
    expect(fullTitle(routeTitle("/app/settings"))).toBe("Settings · WeCanWhen");
  });
  it("falls back to Today for an unknown screen", () => {
    expect(routeTitle("/app/nowhere")).toBe("Today");
    expect(routeTitle(null)).toBe("Today");
  });
});
