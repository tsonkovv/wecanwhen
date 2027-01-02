import { beforeEach, describe, expect, it, vi } from "vitest";

const box = new Map<string, string>();
let blocked = false;
vi.stubGlobal("localStorage", {
  getItem: (k: string) => box.get(k) ?? null,
  setItem: (k: string, v: string) => { if (blocked) throw new Error("full"); box.set(k, String(v)); },
  removeItem: (k: string) => void box.delete(k),
});
vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} });

const { addLogDays, adoptLogDays, forgetLog, logStore, looked, takeJustLogged } = await import("./logDays");
const { todayISO } = await import("./dates");
const { findLogDays, unlogged, wireLog } = await import("./logWatch");
const { actions, ME, replaceState, getState, emptyState } = await import("./store");

const T = "2026-12-24";
const day = (ago: number) => new Date(Date.parse(`${T}T00:00:00Z`) - ago * 86_400_000).toISOString().slice(0, 10);

beforeEach(() => { box.clear(); blocked = false; forgetLog(); });

describe("the days you logged, on this device", () => {
  it("keeps them with your longest run and the stamps they earned", () => {
    addLogDays("", [day(2), day(1), day(0)], T);
    expect(logStore("")).toEqual({ days: [day(2), day(1), day(0)], best: 3, earned: { 3: T }, seen: [] });
    looked("");
    expect(logStore("").seen).toEqual([3]);
  });

  it("keeps each account's own, and hands what you did before signing in to the account", () => {
    addLogDays("", [day(1)], T);
    addLogDays("ana", [day(3)], T);
    expect(logStore("ben").days).toEqual([]);
    adoptLogDays("ana", T);
    expect(logStore("ana").days).toEqual([day(3), day(1)]);
    expect(logStore("").days).toEqual([]);
  });

  it("goes with 'Delete all data on this device'", () => {
    addLogDays("ana", [day(0)], T);
    actions.resetAll();
    expect(logStore("ana").days).toEqual([]);
  });

  it("does without when the device can't save", () => {
    blocked = true;
    expect(() => addLogDays("", [day(0)], T)).not.toThrow();
  });
});

describe("what notes a day", () => {
  it("is something you did, never what the app fills in by itself or a pull from the cloud", () => {
    replaceState({ ...emptyState(), profile: { name: "Ana", onboarded: true, currency: "EUR" }, spaces: [{ id: "s", name: "Us", kind: "couple", owner: ME, createdAt: 1, members: [{ id: ME, name: "Ana" }] }] });
    wireLog();
    actions.setActiveSpace("s");
    replaceState({ ...getState(), notes: [{ id: "n", spaceId: "s", text: "From the cloud", createdAt: 1 }] });
    unlogged(() => actions.addNote("s", "Filled in"));
    expect(logStore("").days).toEqual([]);
    expect(takeJustLogged(todayISO())).toBe(false);
    actions.addNote("s", "Milk");
    expect(logStore("").days).toEqual([todayISO()]);
    // The first thing of the day, shown where you can see it, once.
    expect([takeJustLogged(todayISO()), takeJustLogged(todayISO())]).toEqual([true, false]);
    actions.addNote("s", "Bread");
    expect(takeJustLogged(todayISO())).toBe(false);
  });

  it("finds what the planner already says you did, and takes it to the account you sign in with", () => {
    const noon = Date.now() - 3 * 86_400_000;
    const s = { ...emptyState(), tasks: [{ id: "t", spaceId: "s", title: "Bins", done: false, createdAt: noon, by: ME }] };
    findLogDays(s);
    expect(logStore("").days).toHaveLength(1);
    findLogDays({ ...s, tasks: [], cloud: { userId: "ana", me: {} } });
    expect(logStore("ana").days).toHaveLength(1);
    expect(logStore("").days).toEqual([]);
  });
});
