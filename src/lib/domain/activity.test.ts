import { describe, expect, it } from "vitest";
import { historyFor, KEEP_DAYS, KEEP_PER_LIST, PLAN_KEEP_DAYS, lastTouch, logActivity, trimActivity, type Activity } from "./activity";

const T = Date.parse("2026-12-15T18:00:00Z");
let n = 0;
const a = (over: Partial<Activity>): Activity => ({ id: `a${n++}`, spaceId: "s", list: "shopping", itemId: "i", title: "Bread", action: "added", by: "me", at: T, ...over });

describe("who did what on a list (WCW-103)", () => {
  it("a tick undone by the same person within a minute is in the log, not in the history (WCW-261)", () => {
    const slip = logActivity(logActivity([], a({ action: "bought" })), a({ action: "unbought", at: T + 20_000 }));
    // Both stay: what has gone up to the others can't be taken back, so the score counts from both.
    expect(slip.map((x) => x.action)).toEqual(["bought", "unbought"]);
    expect(historyFor(slip, "s", "shopping")).toEqual([]);
    // later, or by someone else: both lines show
    const bought = a({ action: "bought" });
    expect(historyFor([bought, a({ action: "unbought", at: T + 120_000 })], "s", "shopping")).toHaveLength(2);
    expect(historyFor([bought, a({ action: "unbought", by: "ana", at: T + 1000 })], "s", "shopping")).toHaveLength(2);
  });

  it("a slip in between leaves the tick before and the one after it in the history", () => {
    const h = (list: Activity[]) => historyFor(list, "s", "tasks").map((l) => l.action);
    const line = (action: Activity["action"], s: number, itemId = "i") => a({ list: "tasks", action, itemId, title: itemId, at: T + s * 1000 });
    expect(h([line("done", 0), line("undone", 10), line("done", 20)])).toEqual(["done"]);
    expect(h([line("done", 0), line("undone", 10), line("done", 20), line("undone", 30)])).toEqual([]);
    expect(h([line("added", 0), line("done", 5), line("undone", 9), line("edited", 20)])).toEqual(["edited", "added"]);
    // another item's lines in between change nothing
    expect(h([line("done", 0), line("done", 3, "other"), line("undone", 9)])).toEqual(["done"]);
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

  it("the cap never takes a tick of the two weeks, and answers about plans stay for the streak's sake (WCW-261)", () => {
    const ticks = Array.from({ length: KEEP_PER_LIST + 40 }, (_, i) => a({ action: i % 2 ? "bought" : "unbought", at: T - i * 1000 }));
    const adds = Array.from({ length: KEEP_PER_LIST + 3 }, (_, i) => a({ at: T - i * 1000 }));
    expect(trimActivity(ticks, T)).toBe(ticks);
    expect(trimActivity([...ticks, ...adds], T).filter((x) => x.action === "added")).toHaveLength(KEEP_PER_LIST);
    const plan = (days: number) => a({ list: "plans", action: "kept", was: "2026-06-01T18:00:00.000Z", at: T - days * 86_400_000 });
    const year = plan(364), older = plan(PLAN_KEEP_DAYS + 1);
    expect(trimActivity([year, older], T)).toEqual([year]);
    expect(trimActivity([a({ action: "bought", at: T - (KEEP_DAYS + 1) * 86_400_000 })], T)).toEqual([]);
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

});

describe("to-dos and renames (WCW-103)", () => {
  it("a chore's last turn shows while it stays open, unless changed since", () => {
    expect(lastTouch({ done: false, doneBy: "ana", doneAt: 10, editedBy: "me", editedAt: 5 })).toEqual({ action: "bought", by: "ana", at: 10 });
    expect(lastTouch({ done: false, doneBy: "ana", doneAt: 5, editedBy: "me", editedAt: 10 })).toEqual({ action: "edited", by: "me", at: 10 });
  });
  it("a rename is a line of its own with the old name", () => {
    const list = [a({ action: "edited", title: "Oat milk", was: "Milk", at: T }), a({ action: "edited", title: "Rye", at: T + 1000 })];
    expect(historyFor(list, "s", "shopping").map((l) => [l.titles, l.was])).toEqual([[["Rye"], undefined], [["Oat milk"], "Milk"]]);
  });
});

describe("two lines in one millisecond", () => {
  it("a tick comes before what takes it back, whatever their ids", () => {
    const line = (id: string, action: Activity["action"]): Activity => ({ id, spaceId: "s", list: "tasks", itemId: "t", title: "Bins", action, by: "me", at: 1_000 });
    for (const [a, b, c] of [["1", "2", "3"], ["3", "2", "1"], ["2", "3", "1"]]) expect(historyFor([line(a, "added"), line(b, "done"), line(c, "undone")], "s", "tasks").map((l) => l.action)).toEqual(["added"]);
  });
});
