import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atLocal } from "./dates";
import type { LowDay } from "./lowBattery";
import { dropLow, forgetLow, noteLow, parseLow, stillLow } from "./lowDay";

const DAY = "2027-03-10", H = 3_600_000, at = atLocal(DAY, "15:00");
const last: LowDay = {
  day: DAY, at,
  tasks: [{ id: "t", from: DAY, to: "2027-03-12" }],
  plans: [{ id: "e", ask: "a", was: { start: at, end: at + 3 * H }, to: { start: at, end: at + H / 2 } }],
  rest: ["r"], sleep: { start: at + 15 * H, end: at + 22 * H },
};
const kept = (v: unknown) => parseLow(JSON.stringify({ days: [DAY], last: v })).last;

describe("the low-battery day this phone knows about", () => {
  it("reads back what was written", () => expect(kept({ ...last, who: "me" })).toEqual({ ...last, who: "me" }));

  it.each<[string, object]>([
    ["no owner", { who: undefined }], ["no day", { day: 5 }], ["a day that is none", { day: "tomorrow" }], ["no time", { at: null }], ["a task without its old day", { tasks: [{ id: "t", to: DAY }] }],
    ["a plan without its old time", { plans: [{ id: "e", to: { start: 1, end: 2 } }] }], ["a question that is no id", { plans: [{ ...last.plans[0], ask: 7 }] }],
    ["hours that are no ids", { rest: [1] }], ["a sleep without an end", { sleep: { start: 1 } }],
  ])("has nothing to take back from a damaged one: %s", (_, bad) => expect(kept({ ...last, who: "me", ...bad })).toBeUndefined());

  it("keeps the days when the rest is damaged, and drops what is no day", () => {
    expect(parseLow(JSON.stringify({ days: [DAY, "x", 5, null], last: { day: DAY } }))).toEqual({ days: [DAY] });
    for (const raw of [null, "", "{", "[]", "5", '{"days":7}']) expect(parseLow(raw)).toEqual({ days: [] });
  });

  it("stands until five in the morning: the night belongs to its evening", () => {
    const is = (day: string, time: string) => stillLow(last, atLocal(day, time));
    expect([is("2027-03-09", "23:59"), is(DAY, "00:00"), is(DAY, "23:59"), is("2027-03-11", "04:59"), is("2027-03-11", "05:00")]).toEqual([false, true, true, true, false]);
  });
});

describe("its days", () => {
  const store = new Map<string, string>();
  const days = () => parseLow(store.get("wcw-low-battery-v1") ?? null).days;
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("are each noted once, in order, and Undo takes back today's alone", () => {
    noteLow("me", last);
    noteLow("me", { ...last, day: "2027-03-02" });
    noteLow("me", last);
    expect(days()).toEqual(["2027-03-02", DAY]);
    dropLow();
    expect(days()).toEqual(["2027-03-02"]);
    expect(parseLow(store.get("wcw-low-battery-v1") ?? null).last).toBeUndefined();
    dropLow();
    expect(days()).toEqual(["2027-03-02"]);
    forgetLow();
    expect(store.size).toBe(0);
  });
});
