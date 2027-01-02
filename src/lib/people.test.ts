import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, atLocal, todayISO } from "./dates";
import { canAnswer, FORMER_MEMBER, hasBegun, hasCompany, hasMarkedTime, hasShared, hasSharedPlan, hasSomebody, mayActFor, notJoined, othersHere, othersWithAccount, timesMissing } from "./people";
import { emptyState, ME, type CalEvent, type Space, type State } from "./store";

const TOMAS = "00000000-0000-4000-8000-0000000000a1";
const EVA = "00000000-0000-4000-8000-0000000000a2";
const day = addDays(todayISO(), 2);
const at = (h: string, d = day) => atLocal(d, h);
const couple = (joined: boolean, more: Partial<Space> = {}): Space => ({ id: "c", name: "Couple", kind: "couple", createdAt: 1, owner: ME, members: [{ id: ME, name: "Alex" }, { id: TOMAS, name: "Tomas", ...(joined ? { account: true } : {}) }], ...more });
const alone: Space = { id: "p", name: "Personal", kind: "personal", createdAt: 0, owner: ME, members: [{ id: ME, name: "Alex" }] };
const state = (o: Partial<State> = {}): State => ({ ...emptyState(), spaces: [alone, couple(false)], ...o });
const free = (memberId: string, from = "18:00", to = "22:00", d = day) => ({ id: `${memberId}${from}${d}`, spaceId: "c", memberId, start: at(from, d), end: at(to, d), status: "free" as const });
const plan = (spaceId = "c"): CalEvent => ({ id: `e-${spaceId}`, spaceId, title: "Dinner", start: at("19:00"), end: at("21:00"), allDay: false });

describe("who is really here (WCW-252)", () => {
  it("a typed name is company, but it hasn't joined", () => {
    expect(hasCompany([1])).toBe(false);
    expect(hasCompany(couple(false).members)).toBe(true);
    expect(notJoined(couple(false)).map((m) => m.name)).toEqual(["Tomas"]);
    expect(notJoined(couple(true))).toEqual([]);
    expect(notJoined({ members: [{ id: ME, name: "Alex" }, { id: EVA, name: FORMER_MEMBER }] })).toEqual([]); // gone, not on the way
    expect([...othersWithAccount(couple(true))]).toEqual([TOMAS]);
    expect(othersWithAccount(undefined).size).toBe(0);
  });
  it("somebody is in once they have joined; without accounts a name is all there can be", () => {
    expect(hasSomebody([alone, couple(false)], true)).toBe(false);
    expect(hasSomebody([alone, couple(true)], true)).toBe(true);
    expect(hasSomebody([alone, couple(false)], false)).toBe(true);
    expect(hasSomebody([alone, { ...couple(false), members: [{ id: ME, name: "Alex" }] }], false)).toBe(false);
    expect(hasSomebody([{ ...couple(false), members: [{ id: ME, name: "Alex" }, { id: TOMAS, name: FORMER_MEMBER }] }], false)).toBe(false);
  });
  it("I speak for myself and for names without an account, never for somebody who has one", () => {
    expect(mayActFor(couple(false), TOMAS)).toBe(true);
    expect(mayActFor(couple(true), TOMAS)).toBe(false);
    expect(mayActFor({ members: [{ id: ME, name: "Alex", account: true }] }, ME)).toBe(true);
  });
  it("who can answer: me and whoever joined; without accounts in the build, everybody there is", () => {
    expect([canAnswer(couple(false), ME, true), canAnswer(couple(false), TOMAS, true), canAnswer(couple(true), TOMAS, true), canAnswer(couple(false), TOMAS, false)]).toEqual([true, false, true, true]);
  });
  it("marked time is mine only", () => {
    expect(hasMarkedTime([], ME)).toBe(false);
    expect(hasMarkedTime([free(TOMAS)], ME)).toBe(false);
    expect(hasMarkedTime([free(TOMAS), free(ME)], ME)).toBe(true);
  });
  it("names whose times are missing from now on", () => {
    const s = state({ spaces: [alone, { ...couple(true), members: [...couple(true).members, { id: EVA, name: "Eva" }] }] });
    const missing = (availability: State["availability"]) => timesMissing({ ...s, availability }, s.spaces[1], Date.now()).map((m) => m.name);
    expect(missing([])).toEqual(["Alex", "Tomas", "Eva"]);
    expect(missing([free(ME), free(EVA)])).toEqual(["Tomas"]);
    expect(missing([free(ME), free(EVA), free(TOMAS, "18:00", "22:00", addDays(todayISO(), -3))]), "last week's times say nothing about the coming days").toEqual(["Tomas"]);
  });
});

describe("whether you have begun together (WCW-252)", () => {
  it("a new shared space waits: my own week and a typed name aren't two people yet", () => {
    expect(hasBegun(state())).toBe(false);
    expect(hasBegun(state({ availability: [free(ME)] }))).toBe(false);
    expect(hasBegun(state({ spaces: [alone, { ...couple(false), members: [{ id: ME, name: "Alex" }] }] }))).toBe(false);
  });
  it("somebody joined, somebody else has times, or there is a plan", () => {
    expect(hasBegun(state({ spaces: [alone, couple(true)] }))).toBe(true);
    expect(hasBegun(state({ availability: [free(TOMAS)] }))).toBe(true);
    expect(hasBegun(state({ events: [plan()] }))).toBe(true);
  });
  it("a space for one person stays as it is", () => {
    expect(hasBegun(state({ spaces: [alone] }))).toBe(true);
    expect(hasBegun(state({ activeSpaceId: "p" }))).toBe(true);
  });
});

describe("the first time together (WCW-252)", () => {
  const seen = (o: Partial<State>, id = "c", canJoin = false) => { const s = state(o); return hasShared(s, s.spaces.find((x) => x.id === id), canJoin); };
  it("a marked day of mine is not one", () => {
    expect(seen({})).toBe(false);
    expect(seen({ availability: [free(ME)] })).toBe(false);
    expect(seen({ availability: [free(ME, "18:00", "20:00"), free(TOMAS, "20:00", "22:00")] })).toBe(false);
    expect(seen({ availability: [free(ME, "18:00", "18:30"), free(TOMAS)] }), "half an hour isn't an offer").toBe(false);
  });
  it("time we share is, and it stays that once it has passed", () => {
    expect(seen({ availability: [free(ME), free(TOMAS)] })).toBe(true);
    const old = addDays(todayISO(), -20);
    expect(seen({ availability: [free(ME, "18:00", "22:00", old), free(TOMAS, "18:00", "22:00", old)] })).toBe(true);
  });
  it("where people can join, it needs somebody who has: not a name with a plan or days that I filled in", () => {
    const facts = { availability: [free(ME), free(TOMAS)], events: [plan()] };
    expect(othersHere(couple(false), true).size).toBe(0);
    expect([...othersHere(couple(false), false)]).toEqual([TOMAS]);
    expect(seen(facts, "c", true)).toBe(false);
    expect(seen({ ...facts, spaces: [alone, couple(true)] }, "c", true)).toBe(true);
  });
  it("a plan in a space with somebody else is, one of my own isn't", () => {
    expect(seen({ events: [plan()] })).toBe(true);
    expect(seen({ events: [plan("p")] })).toBe(false);
    expect(seen({ events: [plan("p")] }, "p")).toBe(false);
    expect(seen({ spaces: [alone, { ...couple(false), members: [{ id: ME, name: "Alex" }] }], events: [plan()] })).toBe(false);
    expect(hasSharedPlan(state({ events: [plan("p")] }))).toBe(false);
    expect(hasSharedPlan(state({ events: [plan()] }))).toBe(true);
  });
});

/** The server refuses what I write for somebody with an account (WCW-D43): on this phone alone it made time together that isn't there. */
describe("the store writes nothing in the name of somebody who has joined (WCW-252)", () => {
  beforeEach(() => {
    vi.resetModules();
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) });
  });
  const open = async (joined: boolean) => {
    localStorage.setItem("wcw-data-v1", JSON.stringify({
      ...state({ spaces: [alone, couple(joined)] }), v: 1, profile: { name: "Alex", onboarded: true, currency: "EUR" },
      availability: [free(TOMAS)], events: [plan()],
      polls: [{ id: "q", spaceId: "c", question: "Where?", createdAt: 1, options: [{ id: "a", label: "Ramen", votes: [] }, { id: "b", label: "Pizza", votes: [TOMAS] }] }],
    }));
    return import("./store");
  };
  const { start, end } = free(TOMAS, "08:00", "12:00");
  const morning = { spaceId: "c", memberId: TOMAS, start, end, status: "free" as const };
  const mine = { ...morning, memberId: ME };

  it("their days", async () => {
    const { actions, getState, ActionError } = await open(true);
    const before = getState().availability;
    expect(() => actions.addAvailability(morning)).toThrow(ActionError);
    expect(actions.addAvailabilityMany([morning, mine])).toHaveLength(1);
    expect(actions.swapAvailability([before[0].id], [morning])).toEqual([]);
    actions.deleteAvailability(before[0].id);
    actions.deleteAvailabilityMany([before[0].id]);
    expect(getState().availability.filter((a) => a.memberId === TOMAS)).toEqual(before);
    expect(getState().availability.filter((a) => a.memberId === ME)).toHaveLength(1);
  });
  it("a vote and an answer are mine alone, whoever else is in the space (WCW-256)", async () => {
    for (const joined of [true, false]) {
      vi.resetModules();
      const { actions, getState } = await open(joined);
      actions.toggleVote("q", "a");
      actions.toggleVote("q", "b");
      actions.toggleVote("q", "b");
      actions.answerEvent("e-c", "going");
      expect(actions.suggestPollOption("q", "Sushi")).toBe(true);
      expect(getState().polls[0].options.map((o) => o.votes)).toEqual([[ME], [TOMAS], [ME]]);
      expect(getState().events[0].rsvp).toEqual({ [ME]: "going" });
    }
  });
  it("the days of somebody who is only a name are still filled in here", async () => {
    const { actions, getState } = await open(false);
    actions.addAvailability(morning);
    expect(getState().availability).toHaveLength(2);
  });
});
