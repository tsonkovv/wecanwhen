/** What an earlier version let you answer for a name nobody has joined as (WCW-256), in a build where people can join. */
import { beforeEach, expect, it, vi } from "vitest";
import type { State } from "./store";

vi.mock("./cloud/client", () => ({ cloudEnabled: true, cloud: () => null }));

const TOMAS = "00000000-0000-4000-8000-0000000000a1", EVA = "00000000-0000-4000-8000-0000000000a2", GUEST = "guest:k1:Mia";
const HOME = "00000000-0000-4000-8000-0000000000b1", TRIP = "00000000-0000-4000-8000-0000000000b2";
const people = [{ id: "me", name: "Alex" }, { id: TOMAS, name: "Tomas" }, { id: EVA, name: "Eva", account: true }];
const plan = (id: string, spaceId: string, rsvp: Record<string, string>) => ({ id, spaceId, title: "Dinner", start: 1, end: 2, allDay: false, rsvp });
const poll = (id: string, spaceId: string) => ({ id, spaceId, question: "Where?", createdAt: 1, options: [{ id: `${id}1`, label: "Lake", votes: ["me", TOMAS, EVA, GUEST] }, { id: `${id}2`, label: "Hills", votes: [TOMAS] }] });
const data = (extra: object = {}) => ({
  v: 1, profile: { name: "Alex", onboarded: true, currency: "EUR" }, tasks: [], shopping: [], notes: [], expenses: [], settlements: [], availability: [], activeSpaceId: null,
  spaces: [HOME, TRIP].map((id) => ({ id, name: "Us", kind: "household", owner: "me", createdAt: 0, members: people })),
  events: [plan("a", HOME, { me: "going", [TOMAS]: "no", [EVA]: "maybe" }), plan("b", HOME, { [TOMAS]: "going" }), plan("c", TRIP, { me: "no", [TOMAS]: "going" })],
  polls: [poll("p", HOME), poll("q", TRIP)], ...extra,
});
const said = (s: State) => s.events.map((e) => e.rsvp), votes = (s: State) => s.polls.map((p) => p.options.map((o) => o.votes));

let storage: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  storage = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) });
});

it("on this device alone: nobody stands there with an answer that isn't theirs", async () => {
  storage.set("wcw-data-v1", JSON.stringify(data()));
  const { getState } = await import("./store");
  expect(said(getState())).toEqual([{ me: "going", [EVA]: "maybe" }, undefined, { me: "no" }]);
  expect(votes(getState())).toEqual([[["me", EVA, GUEST], []], [["me", EVA, GUEST], []]]);
});

it("a space the account holds is left alone: what is there came down without them, and a vote from the poll's link is the name's own", async () => {
  storage.set("wcw-data-v1", JSON.stringify(data({ cloud: { userId: "u", me: { [HOME]: "m" } } })));
  const { getState } = await import("./store");
  expect(said(getState())).toEqual([{ me: "going", [TOMAS]: "no", [EVA]: "maybe" }, { [TOMAS]: "going" }, { me: "no" }]);
  expect(votes(getState())[0]).toEqual([["me", TOMAS, EVA, GUEST], [TOMAS]]);
});

it("a vote from a poll's link stays the name's own, also in a backup that is put back signed out", async () => {
  const { actions, getState } = await import("./store");
  const d = data();
  actions.importJSON(JSON.stringify({ ...d, spaces: d.spaces.map((s) => ({ ...s, members: s.members.map((m) => (m.id === TOMAS ? { ...m, byLink: true } : m)) })) }));
  expect(votes(getState())[0]).toEqual([["me", TOMAS, EVA, GUEST], [TOMAS]]);
  expect(said(getState())[1]).toBeUndefined(); // a plan has no link to answer it from
});

it("a backup from before comes back without them too", async () => {
  const { actions, getState } = await import("./store");
  actions.importJSON(JSON.stringify(data()));
  expect(said(getState())[0]).toEqual({ me: "going", [EVA]: "maybe" });
  expect(JSON.parse(storage.get("wcw-data-v1")!).events[1].rsvp).toBeUndefined();
});
