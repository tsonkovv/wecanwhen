import { describe, expect, it } from "vitest";
import { diffSeen, ghosts, shownBefore, snapshot, summary } from "./replay";

const verbs = { done: "bought", added: "added", undone: "put back", removed: "removed" };
const before = [
  { id: "a", done: false, title: "Sugar" },
  { id: "b", done: false, title: "Water" },
  { id: "c", done: false, title: "Bacon" },
];

describe("list replay", () => {
  it("first visit is the baseline: nothing replays", () => {
    expect(diffSeen(undefined, before)).toEqual([]);
  });
  it("finds done, added, un-ticked and removed rows, news first", () => {
    const seen = snapshot([...before, { id: "d", done: true, title: "Eggs" }]);
    const now = [
      { id: "a", done: true, title: "Sugar" },
      { id: "c", done: false, title: "Bacon" },
      { id: "d", done: false, title: "Eggs" },
      { id: "e", done: false, title: "Limes" },
    ];
    expect(diffSeen(seen, now).map((c) => `${c.kind}:${c.title}`)).toEqual(["done:Sugar", "added:Limes", "undone:Eggs", "removed:Water"]);
  });
  it("a row that rests off the list is no news, whether it comes, goes or turns up on its day (WCW-224)", () => {
    const rests = { id: "r", done: false, title: "Car insurance", quiet: true };
    expect(diffSeen(snapshot(before), [...before, rests])).toEqual([]);
    const seen = snapshot([...before, rests]);
    expect(diffSeen(seen, before)).toEqual([]);
    expect(diffSeen(seen, [...before, { ...rests, quiet: false }])).toEqual([]);
    expect(diffSeen(snapshot([...before, { ...rests, quiet: false }]), before).map((c) => c.kind)).toEqual(["removed"]);
  });
  it("shows each row as it was until its turn", () => {
    const seen = snapshot(before);
    const now = [{ id: "a", done: true, title: "Sugar" }, { id: "e", done: false, title: "Limes" }, ...before.slice(1)];
    const ch = diffSeen(seen, now);
    expect(shownBefore(ch, 0, seen, now[0])?.done).toBe(false);
    expect(shownBefore(ch, 1, seen, now[0])?.done).toBe(true);
    expect(shownBefore(ch, 1, seen, now[1])).toBeUndefined();
    expect(shownBefore(ch, 2, seen, now[1])).toEqual(now[1]);
  });
  it("keeps removed rows as ghosts until their turn", () => {
    const seen = snapshot(before);
    const ch = diffSeen(seen, before.slice(0, 2));
    expect(ghosts(ch, 0, seen).map((g) => g.title)).toEqual(["Bacon"]);
    expect(ghosts(ch, 1, seen)).toEqual([]);
  });
  it("says who did it when one other person shares the list", () => {
    const seen = snapshot(before);
    const ch = diffSeen(seen, before.map((x) => ({ ...x, done: true })));
    expect(summary(ch, verbs, "Jamie")).toBe("Jamie bought 3");
    expect(summary(ch, verbs)).toBe("3 bought");
    expect(summary([], verbs)).toBe("");
  });
});
