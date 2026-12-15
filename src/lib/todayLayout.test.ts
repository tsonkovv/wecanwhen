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
    expect(visibleWidgets(DEFAULT_LAYOUTS.couple).slice(0, 3)).toEqual(["next", "hours", "tonight"]);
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
    expect(visibleWidgets(effectiveLayout(null, "couple", [], "days"))).not.toContain("shifts");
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
    expect(l.order.slice(0, 3)).toEqual(["tasks", "next", "hours"]);
    expect(l.order).toHaveLength(WIDGETS.length);
    expect(visibleWidgets(l)).toEqual(["tasks", "hours", "budget"]);
  });
  it("Today by hour joins an arranged Today shown, right under the next shared time", () => {
    const l = parseLayout({ order: ["polls", "next", "tasks"], hidden: [] })!;
    expect(visibleWidgets(l)).toEqual(["polls", "next", "hours", "budget", "tasks"]);
    const kept = parseLayout({ order: [...WIDGETS], hidden: ["hours"] })!;
    expect(visibleWidgets(kept)).not.toContain("hours");
  });
  it("the monthly budget joins an arranged Today shown, after Today by hour (WCW-077)", () => {
    const l = parseLayout({ order: ["hours", "polls"], hidden: [] })!;
    expect(visibleWidgets(l)).toEqual(["hours", "budget", "polls"]);
    expect(l.order.indexOf("budget")).toBe(l.order.indexOf("hours") + 1);
    expect(visibleWidgets(DEFAULT_LAYOUTS.couple).slice(0, 4)).toEqual(["next", "hours", "tonight", "budget"]);
  });
  it("every default shows Today by hour second", () => {
    for (const l of Object.values(DEFAULT_LAYOUTS)) expect(visibleWidgets(l)[1]).toBe("hours");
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
