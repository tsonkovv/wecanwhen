import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUTS, WIDGETS, dominantKind, dropIndex, effectiveLayout, hideWidget, layoutKindOf, moveShown, parseLayout, showWidget, visibleWidgets,
} from "./todayLayout";

const sp = (id: string, kind: string, createdAt = 0) => ({ id, kind, createdAt });

describe("defaults by kind of space", () => {
  it("maps every space kind", () => {
    expect(layoutKindOf("couple")).toBe("couple");
    expect(layoutKindOf("family")).toBe("household");
    expect(layoutKindOf("household")).toBe("household");
    expect(layoutKindOf("travel")).toBe("friends");
    expect(layoutKindOf("personal")).toBe("none");
  });
  it("every default lists every widget exactly once", () => {
    for (const l of Object.values(DEFAULT_LAYOUTS)) expect([...l.order].sort()).toEqual([...WIDGETS].sort());
  });
  it("puts what each kind of space checks first", () => {
    expect(visibleWidgets(DEFAULT_LAYOUTS.couple, ["reminders"]).slice(0, 3)).toEqual(["next", "shifts", "tonight"]);
    expect(visibleWidgets(DEFAULT_LAYOUTS.household)).toContain("chores");
    expect(visibleWidgets(DEFAULT_LAYOUTS.friends)).toContain("together");
  });
  it("follows the space on show, else the most common kind, ties to the oldest", () => {
    const spaces = [sp("p", "personal"), sp("a", "friends", 2), sp("b", "couple", 1), sp("c", "household", 3)];
    expect(dominantKind(spaces, "c")).toBe("household");
    expect(dominantKind(spaces, null)).toBe("couple");
    expect(dominantKind([...spaces, sp("d", "travel", 4)], null)).toBe("friends");
    expect(dominantKind([sp("p", "personal")], null)).toBe("none");
    expect(dominantKind(spaces, "p")).toBe("couple");
  });
});

describe("effective layout", () => {
  it("honours the older Show on Today switches until Today is arranged", () => {
    const l = effectiveLayout(null, "couple", ["upcoming"]);
    expect(visibleWidgets(l)).not.toContain("upcoming");
    const saved = { order: [...WIDGETS], hidden: [] };
    expect(effectiveLayout(saved, "couple", ["upcoming"])).toBe(saved);
  });
  it("brings your week up for shift and night workers", () => {
    expect(visibleWidgets(effectiveLayout(null, "couple", [], "shifts")).slice(0, 2)).toEqual(["next", "shifts"]);
    expect(visibleWidgets(effectiveLayout(null, "couple", [], "days")).slice(0, 2)).toEqual(["next", "shifts"]);
  });
  it("shows what somebody added also where that card is off by default, and leaves an order of their own alone (WCW-259)", () => {
    expect(visibleWidgets(effectiveLayout(null, "friends"))).not.toContain("tasks");
    const l = effectiveLayout(null, "friends", [], null, ["tasks", "shopping"]);
    expect(visibleWidgets(l)).toEqual([...visibleWidgets(DEFAULT_LAYOUTS.friends), "tasks", "shopping"]);
    expect(visibleWidgets(effectiveLayout(null, "couple", [], null, ["tasks"]))).toEqual(visibleWidgets(DEFAULT_LAYOUTS.couple));
    expect(visibleWidgets(effectiveLayout(null, "friends", ["tasks"], null, ["tasks"]))).not.toContain("tasks");
    const saved = { order: [...WIDGETS], hidden: ["tasks" as const] };
    expect(effectiveLayout(saved, "friends", [], null, ["tasks"])).toBe(saved);
  });
  it("leaves out cards whose feature is off", () => {
    expect(visibleWidgets(DEFAULT_LAYOUTS.couple, ["polls"])).not.toContain("polls");
  });
});

describe("parseLayout", () => {
  it("rejects junk", () => {
    for (const v of [null, 3, "x", [], { order: "x" }]) expect(parseLayout(v)).toBeNull();
  });
  it("drops unknown and repeated ids and appends new widgets hidden", () => {
    const l = parseLayout({ order: ["tasks", "nope", "tasks", "next"], hidden: ["next", "zzz"] })!;
    expect(l.order.slice(0, 2)).toEqual(["tasks", "next"]);
    expect(l.order).toHaveLength(WIDGETS.length);
    expect(visibleWidgets(l)).toEqual(["tasks", "reminders", "budget"]);
  });
  it("the monthly budget joins an arranged Today shown, after the Timeline (WCW-077)", () => {
    const l = parseLayout({ order: ["shifts", "polls"], hidden: [] })!;
    expect(visibleWidgets(l)).toEqual(["shifts", "reminders", "budget", "polls"]);
    expect(visibleWidgets(parseLayout({ order: ["polls", "next"], hidden: [] })!)).toEqual(["polls", "next", "reminders", "budget"]);
    expect(visibleWidgets(DEFAULT_LAYOUTS.couple).slice(0, 5)).toEqual(["next", "shifts", "reminders", "tonight", "budget"]);
  });
  it("a Today arranged with Today by hour keeps it as the Timeline, in the same place", () => {
    const l = parseLayout({ order: ["polls", "next", "hours", "tasks"], hidden: [] })!;
    expect(visibleWidgets(l)).toEqual(["polls", "next", "shifts", "reminders", "budget", "tasks"]);
    const both = parseLayout({ order: ["next", "hours", "tasks", "shifts"], hidden: ["shifts"] })!;
    expect(visibleWidgets(both)).toEqual(["next", "tasks", "shifts", "reminders", "budget"]);
    const off = parseLayout({ order: ["next", "hours"], hidden: ["hours"] })!;
    expect(visibleWidgets(off)).toEqual(["next", "reminders", "budget"]);
  });
  it("reminders that are up show on every kind of Today, right after the week (WCW-224)", () => {
    for (const l of Object.values(DEFAULT_LAYOUTS)) expect(visibleWidgets(l)[2]).toBe("reminders");
  });
  it("every default shows the Timeline second", () => {
    for (const l of Object.values(DEFAULT_LAYOUTS)) expect(visibleWidgets(l)[1]).toBe("shifts");
  });
});

describe("editing", () => {
  const base = DEFAULT_LAYOUTS.couple;
  const shown = visibleWidgets(base);
  it("moves a card among the shown ones and keeps hidden ones hidden", () => {
    const l = moveShown(base, shown, 0, 2);
    expect(visibleWidgets(l).slice(0, 3)).toEqual([shown[1], shown[2], shown[0]]);
    expect(l.hidden).toEqual(base.hidden);
    expect(moveShown(base, shown, 0, 99)).toBe(base);
  });
  it("removes and adds back at the bottom", () => {
    const off = hideWidget(base, "tonight");
    expect(visibleWidgets(off)).not.toContain("tonight");
    const on = showWidget(off, "balances");
    expect(visibleWidgets(on).at(-1)).toBe("balances");
    expect(showWidget(on, "balances")).toBe(on);
  });
  it("drops where the dragged centre passes other centres", () => {
    const c = [50, 130, 210, 290];
    expect(dropIndex(c, 0, 50)).toBe(0);
    expect(dropIndex(c, 0, 140)).toBe(1);
    expect(dropIndex(c, 0, 400)).toBe(3);
    expect(dropIndex(c, 3, 10)).toBe(0);
    expect(dropIndex(c, 3, 200)).toBe(2);
  });
});
