import { describe, expect, it } from "vitest";
import { historyFor, KEEP_DAYS, KEEP_PER_LIST, lastTouch, listTitles, logActivity, trimActivity, type Activity } from "./activity";

const T = Date.parse("2026-12-15T18:00:00Z");
let n = 0;
const a = (over: Partial<Activity>): Activity => ({ id: `a${n++}`, spaceId: "s", list: "shopping", itemId: "i", title: "Bread", action: "added", by: "me", at: T, ...over });

describe("who did what on a list (WCW-102)", () => {
  it("a tick undone by the same person within a minute leaves no trace", () => {
    const one = logActivity([], a({ action: "bought" }));
    expect(logActivity(one, a({ action: "unbought", at: T + 20_000 }))).toEqual([]);
    // later, or by someone else: both lines stay
    expect(logActivity(one, a({ action: "unbought", at: T + 120_000 }))).toHaveLength(2);
    expect(logActivity(one, a({ action: "unbought", by: "ana", at: T + 1000 }))).toHaveLength(2);
  });

  it("keeps two weeks and a cap per list, newest first", () => {
    const old = a({ at: T - (KEEP_DAYS + 1) * 86_400_000 });
    const fresh = a({});
    expect(trimActivity([old, fresh], T)).toEqual([fresh]);
    const many = Array.from({ length: KEEP_PER_LIST + 5 }, (_, i) => a({ at: T - i * 1000 }));
    const kept = trimActivity(many, T);
    expect(kept).toHaveLength(KEEP_PER_LIST);
    expect(kept.some((x) => x.at === T)).toBe(true);
    const fine = [fresh];
    expect(trimActivity(fine, T)).toBe(fine);
  });

  it("the row names the latest doing: bought, then changed, then added", () => {
    expect(lastTouch({ done: true, doneBy: "ana", doneAt: 5, editedBy: "me", addedBy: "me" })).toEqual({ action: "bought", by: "ana", at: 5 });
    expect(lastTouch({ done: false, doneBy: "ana", editedBy: "me", editedAt: 3, addedBy: "ana" })).toEqual({ action: "edited", by: "me", at: 3 });
    expect(lastTouch({ done: false, addedBy: "ana" })).toEqual({ action: "added", by: "ana" });
    expect(lastTouch({ done: false })).toBeNull();
  });

  it("history groups one person's run of the same doing into one line", () => {
    const list = [
      a({ title: "Bread", at: T }), a({ title: "Milk", at: T + 1000 }), a({ title: "Eggs", at: T + 2000, by: "ana" }),
      a({ title: "Milk", action: "bought", at: T + 60_000, by: "ana" }), a({ title: "Bread", spaceId: "other" }),
    ];
    const h = historyFor(list, "s", "shopping");
    expect(h.map((l) => [l.by, l.action, l.titles])).toEqual([
      ["ana", "bought", ["Milk"]],
      ["ana", "added", ["Eggs"]],
      ["me", "added", ["Milk", "Bread"]],
    ]);
  });

  it("names things the way people say them", () => {
    expect(listTitles(["Bread"])).toBe("Bread");
    expect(listTitles(["Bread", "Milk"])).toBe("Bread and Milk");
    expect(listTitles(["Bread", "Milk", "Eggs"])).toBe("Bread, Milk and Eggs");
    expect(listTitles(["Bread", "Milk", "Eggs", "Tea", "Rice"])).toBe("Bread, Milk and 3 more");
  });
});
