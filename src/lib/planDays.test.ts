import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atLocal } from "./dates";
import { gentleDays, streakState, type KeptLog } from "./domain/kept";
import { leftDays, notePlanDays } from "./planDays";
import type { CalEvent, Space } from "./store";

// Mondays: 1, 8, 15 and 22 March 2027.
const HOME = "home", MINE = "mine", FRI = "2027-03-12", TUE = "2027-03-16", TODAY = "2027-03-10";
const spaces = [{ id: HOME, name: "Home", kind: "couple", owner: "me", createdAt: 0, members: [{ id: "me", name: "Tom" }, { id: "ana", name: "Ana" }] }, { id: MINE, name: "Personal", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Tom" }] }] as Space[];
const plan = (day: string, over: Partial<CalEvent> = {}): CalEvent => ({ id: "din", spaceId: HOME, title: "Dinner", start: atLocal(day, "19:00"), end: atLocal(day, "21:00"), allDay: false, ...over });
const see = (...events: CalEvent[]) => notePlanDays({ spaces, events }, TODAY);

describe("a plan that moved to another week, whoever moved it (WCW-260)", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leaves its old week for the streak to skip, until it is back there", () => {
    see(plan(FRI));
    expect(leftDays()).toEqual([]);
    see(plan(TUE));
    expect(leftDays()).toEqual([FRI]);
    see(plan("2027-03-11"));
    expect(leftDays()).toEqual([TUE]);
    see(plan(FRI));
    expect(leftDays()).toEqual([TUE]);
  });

  it("another day of the same week is no other week, and my own plans have no streak", () => {
    see(plan("2027-03-13"));
    see(plan("2027-03-14"));
    see(plan(FRI, { id: "gym", spaceId: MINE }));
    see(plan(TUE, { id: "gym", spaceId: MINE }));
    expect(leftDays()).toEqual([]);
  });

  it("keeps the run on the phone of whoever said yes to the other week", () => {
    const log: KeptLog = { a: { a: "kept", day: "2027-02-19" }, b: { a: "kept", day: "2027-02-26" } };
    see(plan(FRI));
    see(plan(TUE));
    const kept: KeptLog = { ...log, din: { a: "kept", day: TUE } };
    expect(streakState(kept, TUE).weeks).toBe(1);
    expect(streakState(kept, TUE, gentleDays(kept, leftDays())).weeks).toBe(3);
  });

  it("writes only what changed, drops what is long gone, and survives a damaged note", () => {
    see(plan(FRI));
    const raw = store.get("wcw-plan-days");
    const set = vi.spyOn(localStorage, "setItem");
    see(plan(FRI));
    expect(set).not.toHaveBeenCalled();
    expect(raw).not.toMatch(/Dinner/);
    notePlanDays({ spaces, events: [] }, "2027-12-10"); // as long as a run is counted
    expect(store.get("wcw-plan-days")).toBe(raw);
    notePlanDays({ spaces, events: [] }, "2028-05-12");
    expect(store.get("wcw-plan-days")).toBe("{}");
    for (const bad of ["{", "[]", "5", '{"x":7,"y":["no day"]}']) {
      store.set("wcw-plan-days", bad);
      expect(leftDays()).toEqual([]);
      see(plan(FRI));
      expect(leftDays()).toEqual([]);
    }
  });
});
