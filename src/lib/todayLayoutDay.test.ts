/** The "Today together" card in the order of Today, with its switch on (WCW-261). Without it: todayLayout.test.ts, unchanged. */
import { describe, expect, it, vi } from "vitest";
vi.mock("./domain/scoreFlag", () => ({ TOGETHER_SCORE: true }));
import { DEFAULT_LAYOUTS, WIDGETS, effectiveLayout, parseLayout, visibleWidgets } from "./todayLayout";

describe("where “Today together” stands", () => {
  it("comes right after the next time together, for everyone", () => {
    for (const l of Object.values(DEFAULT_LAYOUTS)) {
      expect(visibleWidgets(l).slice(0, 3)).toEqual(["next", "day", "shifts"]);
      expect([...l.order].sort()).toEqual([...WIDGETS].sort());
    }
    expect(visibleWidgets(effectiveLayout(null, "couple", [], "nights")).slice(0, 3)).toEqual(["next", "day", "shifts"]);
  });
  it("joins a Today somebody arranged where its rows used to be, or under the next time together", () => {
    const at = (order: string[], hidden: string[] = []) => visibleWidgets(parseLayout({ order: [...order, "budget", "reminders"], hidden: [...hidden, "budget", "reminders"] })!);
    expect(at(["polls", "shopping", "tasks", "next"])).toEqual(["polls", "day", "shopping", "tasks", "next"]);
    expect(at(["next", "polls", "tasks"])).toEqual(["next", "day", "polls", "tasks"]);
    // Switched-off cards say nothing about where it belongs.
    expect(at(["chores", "polls", "tasks"], ["chores"])).toEqual(["polls", "day", "tasks"]);
  });
  it("stays away from a Today that shows none of what it would", () => {
    const l = parseLayout({ order: ["polls", "tasks", "next"], hidden: ["tasks", "next"] })!;
    expect(l.order).toContain("day");
    expect(visibleWidgets(l)).not.toContain("day");
  });
  it("keeps the place somebody gave it", () => {
    expect(visibleWidgets(parseLayout({ order: ["tasks", "day", "next"], hidden: ["next"] })!).slice(0, 2)).toEqual(["tasks", "day"]);
  });
});
