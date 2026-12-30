import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sayChange, sayYes } from "./askAnswer";
import { offerTime, settleOffers } from "./askOffer";
import { forgetAskSeen, hasOffers } from "./askSeen";
import { atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { viewOf } from "./domain/asks";
import { emptyState, getState, replaceState, type CalEvent, type Space } from "./store";

const WED = "2026-12-30", NOW = atLocal(WED, "10:00"), DAY = 86_400_000;
const names = [["me", "Ana"], ["ben", "Ben"], ["cyn", "Cyn"]] as const;
const crowd: Space = { id: "crowd", name: "Crowd", kind: "friends", owner: "me", createdAt: 0, members: names.map(([id, name]) => ({ id, name, ...(id === "me" ? {} : { account: true }) })) };
const cinema: CalEvent = { id: "cin", spaceId: "crowd", title: "Cinema", start: atLocal(WED, "19:00"), end: atLocal(WED, "22:00"), allDay: false };
const short = { start: cinema.start, end: atLocal(WED, "19:30") };
const event = () => getState().events[0], at = () => `${isoFromMs(event().start)} ${hhmmFromMs(event().start)}-${hhmmFromMs(event().end)}`;
const LONG = `${WED} 19:00-22:00`, SHORT = `${WED} 19:00-19:30`;
const says = (answers: Record<string, "yes" | "no" | "change">) => replaceState({ ...getState(), asks: getState().asks.map((a) => (a.by === "me" ? { ...a, answers } : a)) });
const move = (to: { start: number; end: number }) => replaceState({ ...getState(), events: [{ ...event(), ...to }] });
const settle = (now = NOW) => settleOffers(getState(), now, true);

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  replaceState({ ...emptyState(), spaces: [crowd], events: [cinema] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("another time I offered, when several decide (WCW-260)", () => {
  it("waits while somebody is quiet or can’t", () => {
    offerTime(event(), short);
    settle();
    says({ ben: "yes" });
    settle();
    says({ ben: "yes", cyn: "no" });
    settle();
    expect(at()).toBe(LONG);
  });

  it("two yeses that crossed on the way: my phone moves it, and all of us are in", () => {
    offerTime(event(), short);
    says({ ben: "yes", cyn: "yes" });
    settle();
    expect(at()).toBe(SHORT);
    expect(event().rsvp).toEqual({ ben: "going", cyn: "going" });
  });

  it("somebody puts it back by hand afterwards: it stays there, whoever had moved it", () => {
    for (const moved of [() => settle(), () => { move(short); settle(); }]) {
      replaceState({ ...emptyState(), spaces: [crowd], events: [cinema] });
      offerTime(event(), short);
      says({ ben: "yes", cyn: "yes" });
      moved();
      expect(at()).toBe(SHORT);
      move(cinema);
      settle();
      expect(at()).toBe(LONG);
    }
  });

  it("the last one who was still quiet leaves: the rest have agreed", () => {
    offerTime(event(), short);
    says({ ben: "yes" });
    replaceState({ ...getState(), spaces: [{ ...crowd, members: crowd.members.slice(0, 2) }] });
    settle();
    expect(at()).toBe(SHORT);
  });

  it("another day too, days after I asked, and an offer I made back", () => {
    const sat = { start: cinema.start + 3 * DAY, end: cinema.end + 3 * DAY };
    replaceState({ ...getState(), asks: [{ id: "q", spaceId: "crowd", kind: "event", items: ["cin"], by: "ben", at: NOW - 1000, ...short }] });
    sayChange(getState(), viewOf(getState(), getState().asks[0], NOW, true)!, sat);
    says({ ben: "yes", cyn: "yes" });
    settle(NOW + 2 * 3_600_000);
    expect(at()).toBe("2027-01-02 19:00-22:00");
  });

  it("not once its time has come", () => {
    offerTime(event(), short);
    says({ ben: "yes", cyn: "yes" });
    settle(short.start);
    expect([at(), hasOffers()]).toEqual([LONG, false]);
  });

  it("not while the plan is somewhere else; once that was undone, yes", () => {
    offerTime(event(), short);
    says({ ben: "yes", cyn: "yes" });
    move({ start: cinema.start + DAY, end: cinema.end + DAY });
    settle();
    expect(at()).toBe("2026-12-31 19:00-22:00");
    move(cinema);
    settle();
    expect(at()).toBe(SHORT);
  });

  it("moved and put back by hand while my phone was off: it stays", () => {
    offerTime(event(), short);
    // Ben said yes like the others, and has moved it himself since (`changePlan`).
    says({ ben: "change", cyn: "yes" });
    settle();
    expect(at()).toBe(LONG);
  });

  it("one decided when I asked and has left: the others’ yeses can cross as well", () => {
    replaceState({ ...getState(), asks: [{ id: "first", spaceId: "crowd", kind: "event", items: ["cin"], by: "ben", at: NOW - 1000 }] });
    offerTime(event(), short);
    replaceState({ ...getState(), spaces: [{ ...crowd, members: [...crowd.members.filter((m) => m.id !== "ben"), { id: "dan", name: "Dan", account: true }] }] });
    says({ cyn: "yes", dan: "yes" });
    settle();
    expect(at()).toBe(SHORT);
  });

  it("the planner isn’t here yet: it waits for it", () => {
    offerTime(event(), short);
    says({ ben: "yes", cyn: "yes" });
    const full = getState();
    replaceState(emptyState());
    settle();
    replaceState(full);
    settle();
    expect(at()).toBe(SHORT);
  });

  it("taken back, it is no offer; and broken storage is none", () => {
    offerTime(event(), short);
    replaceState({ ...getState(), asks: [] });
    settle();
    expect(at()).toBe(LONG);
    for (const raw of ["[1", "7", '{"a":5}', '{"a":{"was":{"start":1}}}']) { store.set("wcw-offers-v1", raw); expect(hasOffers()).toBe(false); }
    store.set("wcw-offers-v1", "{}");
    forgetAskSeen();
    expect(store.has("wcw-offers-v1")).toBe(false);
  });
});

describe("the last yes of a group", () => {
  it("brings those along who had said yes before", () => {
    const q = { id: "q", spaceId: "crowd", kind: "event" as const, items: ["cin"], by: "ben", at: NOW - 1000, ...short, answers: { cyn: "yes" as const } };
    replaceState({ ...getState(), asks: [q] });
    sayYes(getState(), viewOf(getState(), q, NOW, true)!);
    expect(at()).toBe(SHORT);
    expect(event().rsvp).toEqual({ me: "going", ben: "going", cyn: "going" });
  });
});
