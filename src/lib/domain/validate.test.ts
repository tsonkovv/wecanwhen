import { describe, expect, it } from "vitest";
import { checkData } from "./validate";

const space = { id: "s1", name: "Home", kind: "household", owner: "me", createdAt: 1, members: [{ id: "me", name: "Alex" }] };
const event = { id: "e1", spaceId: "s1", title: "Dinner", start: 1, end: 2, allDay: false };
const sound = { v: 1, profile: { name: "Alex", onboarded: true, currency: "EUR" }, spaces: [space], events: [event], activeSpaceId: "s1" };

describe("checkData (QA-06)", () => {
  it("passes sound data through unchanged, unknown fields kept", () => {
    const r = checkData({ ...sound, futureList: [1], events: [{ ...event, futureField: "x" }] });
    expect(r.issues).toEqual([]);
    expect(r.data.events).toEqual([{ ...event, futureField: "x" }]);
    expect(r.data.futureList).toEqual([1]);
    expect(r.data.activeSpaceId).toBe("s1");
  });

  it("fills lists an older backup doesn't have, without calling it damage", () => {
    const r = checkData({ v: 1, profile: sound.profile, spaces: [] });
    expect(r.issues).toEqual([]);
    expect(r.data.polls).toEqual([]);
    expect(r.data.settlements).toEqual([]);
  });

  it("repairs the QA-06 repro: events null", () => {
    const r = checkData({ v: 1, profile: { name: "X", onboarded: true, currency: "EUR" }, spaces: [], events: null });
    expect(r.data.events).toEqual([]);
    expect(r.issues).toEqual(["events is not a list"]);
  });

  it("drops damaged items and says how many", () => {
    const r = checkData({ ...sound, events: [event, null, { ...event, id: "e2", start: "soon" }], tasks: "nope" });
    expect(r.data.events).toEqual([event]);
    expect(r.data.tasks).toEqual([]);
    expect(r.issues).toEqual(["2 of 3 events are damaged", "tasks is not a list"]);
  });

  it("checks nested members, poll options and expense shares", () => {
    const r = checkData({
      ...sound,
      spaces: [{ ...space, members: [{ id: 1 }] }],
      polls: [{ id: "p", spaceId: "s1", question: "?", createdAt: 1, options: [{ id: "o", label: "Fri", votes: null }] }],
      expenses: [{ id: "x", spaceId: "s1", title: "T", paidBy: "me", currency: "EUR", totalMinor: 1.5, shares: [], date: "2026-01-01" }],
    });
    expect(r.data.spaces).toEqual([]);
    expect(r.data.polls).toEqual([]);
    expect(r.data.expenses).toEqual([]);
    expect(r.issues).toHaveLength(3);
  });

  it("repairs a broken profile and an active space that no longer exists", () => {
    const r = checkData({ ...sound, profile: { name: 5, onboarded: "yes", currency: "BTC" }, activeSpaceId: "gone" });
    expect(r.data.profile).toEqual({ name: "", onboarded: false, currency: "EUR" });
    expect(r.issues).toHaveLength(3);
    expect(r.data.activeSpaceId).toBeNull();
    expect(checkData({ ...sound, profile: null }).issues).toEqual(["profile is not an object"]);
  });
});
