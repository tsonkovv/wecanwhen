import { describe, expect, it } from "vitest";
import { allDone, newlyDone, parseSeen, setupSteps } from "./setupSteps";

const facts = { picture: false, invited: false, standalone: false };

describe("Your setup (WCW-116)", () => {
  it("lists picture, invite and Home Screen, plus alerts only where alerts exist", () => {
    expect(setupSteps(facts).map((s) => s.id)).toEqual(["picture", "invite", "home"]);
    expect(setupSteps({ ...facts, alerts: false }).map((s) => s.id)).toEqual(["picture", "invite", "alerts", "home"]);
  });

  it("alerts still being checked count as not done", () => {
    expect(setupSteps({ ...facts, alerts: null }).find((s) => s.id === "alerts")?.done).toBe(false);
  });

  it("celebrates nothing on the first look, only what got done since", () => {
    const steps = setupSteps({ ...facts, picture: true });
    expect(newlyDone(steps, null)).toEqual([]);
    expect(newlyDone(steps, [])).toEqual(["picture"]);
    expect(newlyDone(steps, ["picture"])).toEqual([]);
  });

  it("is all done only when every step that applies is done", () => {
    expect(allDone(setupSteps({ picture: true, invited: true, standalone: true }))).toBe(true);
    expect(allDone(setupSteps({ picture: true, invited: true, standalone: true, alerts: false }))).toBe(false);
  });

  it("reads the device record safely", () => {
    expect(parseSeen(null)).toEqual({ seen: null, finished: false });
    expect(parseSeen("not json")).toEqual({ seen: null, finished: false });
    expect(parseSeen('{"seen":["picture","bogus"],"finished":true}')).toEqual({ seen: ["picture"], finished: true });
  });
});
