import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BEAT_MS, drawn, holdRow, letGo, onLeave, sitsDone, type HeldRows } from "./ticking";

const milk = { id: "milk", done: false, title: "Milk" };
const eggs = { id: "eggs", done: false, title: "Eggs" };

describe("a ticked row waits a beat before it moves", () => {
  it("draws the waiting row ticked, still in the open list", () => {
    const waiting: HeldRows = new Map([["milk", { row: { ...milk, done: true }, before: milk, sitsDone: false }]]);
    // The data already says done; the list keeps the row where it was.
    const now = [{ ...milk, done: true }, eggs];
    expect(drawn(now, waiting).map((x) => [x.id, x.done, sitsDone(x, waiting)])).toEqual([["milk", true, false], ["eggs", false, false]]);
  });
  it("keeps a repeating chore's old day while it waits, though its next turn is already set", () => {
    const before = { id: "bins", done: false, due: "2026-12-23" };
    const waiting: HeldRows = new Map([["bins", { row: { ...before, done: true }, before, sitsDone: false }]]);
    expect(drawn([{ id: "bins", done: false, due: "2026-12-30" }], waiting)[0]).toEqual({ id: "bins", done: true, due: "2026-12-23" });
  });
  it("shows a row that is gone from the data as gone, waiting or not", () => {
    const waiting: HeldRows = new Map([["milk", { row: { ...milk, done: true }, before: milk, sitsDone: false }]]);
    expect(drawn([eggs], waiting)).toEqual([eggs]);
  });
  it("draws the list as it is when nothing waits", () => {
    const items = [milk, eggs];
    expect(drawn(items, new Map())).toBe(items);
    expect(sitsDone({ id: "x", done: true }, new Map())).toBe(true);
  });
});

describe("the beat", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); });

  it("gives the row back once when it is let go", () => {
    holdRow(milk);
    expect(letGo("milk")).toEqual(milk);
    expect(letGo("milk")).toBeUndefined();
  });
  it("starts again with every tick, so a few ticked in a row leave together", () => {
    holdRow(milk);
    vi.advanceTimersByTime(BEAT_MS - 100);
    holdRow(eggs);
    vi.advanceTimersByTime(BEAT_MS - 100);
    // Milk would have left by now on its own.
    expect(letGo("milk")).toEqual(milk);
    vi.advanceTimersByTime(200);
    expect(letGo("eggs")).toBeUndefined();
  });
  it("says who leaves, once, and nobody who was taken back", () => {
    const left: string[][] = [];
    const stop = onLeave((rows) => left.push(rows.map((r) => r.row.id)));
    holdRow(milk);
    holdRow(eggs);
    letGo("eggs");
    vi.advanceTimersByTime(BEAT_MS);
    expect(left).toEqual([["milk"]]);
    holdRow(eggs);
    letGo("eggs");
    vi.advanceTimersByTime(BEAT_MS);
    expect(left).toHaveLength(1);
    stop();
    holdRow(milk);
    vi.advanceTimersByTime(BEAT_MS);
    expect(left).toHaveLength(1);
  });
});
