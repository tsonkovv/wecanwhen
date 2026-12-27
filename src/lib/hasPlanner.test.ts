import { describe, expect, it } from "vitest";
import { plannerHere } from "./hasPlanner";

describe("plannerHere (WCW-252)", () => {
  it("is true only for a planner somebody has set up", () => {
    expect(plannerHere(JSON.stringify({ v: 9, profile: { name: "Sam", onboarded: true } }))).toBe(true);
    expect(plannerHere(JSON.stringify({ v: 9, profile: { name: "", onboarded: false } }))).toBe(false);
  });
  it("is false for nothing, damaged or odd data, without throwing", () => {
    for (const raw of [null, "", "{", "null", "[]", "3", '{"profile":null}', '{"profile":{"onboarded":"yes"}}']) expect(plannerHere(raw)).toBe(false);
  });
});
