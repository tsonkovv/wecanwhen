import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSeen } from "./clashSeen";
import { addDays, atLocal, todayISO } from "./dates";
import { busyDuring } from "./plan";
import { clashes } from "./rescue";
import { addPlan, answersAt, changePlan, movePlan } from "./savePlan";
import { actions, emptyState, getState, replaceState, type CalEvent } from "./store";

// One way to save a plan, whichever form it comes from (WCW-252).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() });
const day = addDays(todayISO(), 2);
const at = (h: string, d = day) => atLocal(d, h);
let spaceId = "", sam = "", kim = "";
const busy = (memberId: string, from: string, to: string) => actions.addAvailability({ spaceId, memberId, status: "busy", start: at(from), end: at(to) });
const plan = (from: string, to: string) => ({ spaceId, title: "Dinner", start: at(from), end: at(to), allDay: false });
const saved = (id: string) => getState().events.find((e) => e.id === id)!;
const news = () => clashes(getState(), Date.now(), getSeen()).map((c) => c.busy.map((b) => b.memberId));

beforeEach(() => {
  localStorage.clear();
  replaceState(emptyState());
  spaceId = actions.createSpace("Home", "household", ["Sam", "Kim"]);
  [sam, kim] = getState().spaces.find((x) => x.id === spaceId)!.members.filter((m) => m.id !== "me").map((m) => m.id);
});

describe("whose busy hours a plan lies in", () => {
  it("says who and when, you first, and leaves out who can't come", () => {
    busy(sam, "09:00", "18:00");
    busy(sam, "17:00", "19:00"); // said twice: one stretch
    busy("me", "16:00", "17:00");
    busy(kim, "20:00", "21:00");
    const during = (from: string, to: string, rsvp?: CalEvent["rsvp"]) => busyDuring(getState(), spaceId, at(from), at(to), rsvp);
    expect(during("16:00", "18:00")).toEqual([{ memberId: "me", start: at("16:00"), end: at("17:00") }, { memberId: sam, start: at("09:00"), end: at("19:00") }]);
    expect(during("16:00", "18:00", { [sam]: "no" }).map((b) => b.memberId)).toEqual(["me"]);
    expect(during("19:00", "20:00")).toEqual([]);
  });
});

describe("a plan over busy hours", () => {
  it("is no news right after it was saved, and is once more hours land on it", () => {
    busy(sam, "09:00", "18:00");
    addPlan(plan("16:00", "18:00"));
    expect(news()).toEqual([]);
    busy("me", "15:00", "17:00");
    expect(news()).toEqual([["me", sam]]);
  });
  it("is no news after it was moved there on purpose", () => {
    busy(sam, "09:00", "18:00");
    const id = addPlan(plan("19:00", "20:00"));
    changePlan(saved(id), { ...saved(id), start: at("16:00"), end: at("17:00") });
    expect(news()).toEqual([]);
  });
});

describe("a plan at another time", () => {
  const answered = () => {
    const id = addPlan(plan("19:00", "21:00"));
    actions.put("events", { ...saved(id), rsvp: { me: "going", [sam]: "going", [kim]: "maybe" } });
    return id;
  };
  it("keeps only the answer of the person who moved it, and Undo brings the others back", () => {
    const id = answered(), before = saved(id);
    const r = changePlan(before, { ...before, start: at("18:00"), end: at("20:00") });
    expect(r.moved).toBe(true);
    expect(saved(id).rsvp).toEqual({ me: "going" });
    r.undo();
    expect(saved(id)).toEqual(before);
  });
  it("asks whoever couldn't come at the old time again, me too", () => {
    const id = addPlan(plan("19:00", "21:00"));
    actions.put("events", { ...saved(id), rsvp: { me: "no", [sam]: "no" } });
    busy(sam, "15:00", "17:00");
    const before = saved(id), late = { start: at("16:00"), end: at("18:00") };
    expect([answersAt(before, before), answersAt(before, late)]).toEqual([before.rsvp, undefined]);
    // Sam is busy then: said before it is saved, so it is no news after.
    expect(busyDuring(getState(), spaceId, late.start, late.end, answersAt(before, late)).map((b) => b.memberId)).toEqual([sam]);
    const r = changePlan(before, { ...before, ...late });
    expect(saved(id).rsvp).toBeUndefined();
    expect(news()).toEqual([]);
    r.undo();
    expect(saved(id)).toEqual(before);
  });
  it("leaves the answers alone while its time stands", () => {
    const id = answered(), before = saved(id);
    expect(changePlan(before, { ...before, title: "Pizza" }).moved).toBe(false);
    expect(saved(id)).toEqual({ ...before, title: "Pizza" });
  });
  it("leaves an answer from somebody's own account to the server, which takes it back", () => {
    const id = answered(), before = saved(id), s = getState();
    replaceState({ ...s, spaces: s.spaces.map((x) => ({ ...x, members: x.members.map((m) => (m.id === sam ? { ...m, account: true } : m)) })) });
    changePlan(before, { ...before, end: at("22:00") });
    expect(saved(id).rsvp).toEqual({ me: "going", [sam]: "going" });
  });
});

describe("other times somebody has offered for a plan that is moved by hand (WCW-260)", () => {
  const H = 3_600_000, offer = (id: string, by: string, from: string, more: object = {}) => ({ id, spaceId, kind: "event" as const, items: ["e"], by, at: Date.now() - H, start: at(from), end: at(from) + H, ...more });
  const dinner = () => ({ id: "e", ...plan("19:00", "21:00") }), asks = (...list: ReturnType<typeof offer>[]) => replaceState({ ...getState(), events: [dinner()], asks: list });
  const said = () => Object.fromEntries(getState().asks.map((a) => [a.id, a.answers ?? {}]));
  const elsewhere = () => { const e = getState().events[0]; return changePlan(e, { ...e, start: at("10:00"), end: at("12:00") }); };

  it("mine go, and to everybody else’s that is my word: another time. Undo brings all of it back", () => {
    asks(offer("mine", "me", "12:00", { answers: { [sam]: "yes" } }), offer("sams", sam, "13:00", { answers: { me: "yes", [kim]: "yes" } }), offer("kims", kim, "14:00"));
    const was = getState(), { undo } = elsewhere();
    expect(said()).toEqual({ sams: { me: "change", [kim]: "yes" }, kims: { me: "change" } });
    undo();
    expect([getState().events, said()]).toEqual([was.events, { sams: { me: "yes", [kim]: "yes" }, kims: {}, mine: { [sam]: "yes" } }]);
  });
  it("also away from the time that was taken: my phone that was off doesn’t bring it back", () => {
    asks(offer("sams", sam, "19:00", { end: at("21:00"), answers: { me: "yes" } }));
    elsewhere();
    expect(said()).toEqual({ sams: { me: "change" } });
  });
  it("not the one it moves to, nor one I said no to, one that is over or an older one of the same person", () => {
    asks(offer("there", sam, "10:00", { end: at("12:00") }), offer("no", kim, "14:00", { answers: { me: "no" } }), offer("old", kim, "15:00", { at: Date.now() - 2 * H }), offer("past", "zoe", "14:00", { start: Date.now() - H, end: Date.now() + H }));
    const was = said();
    elsewhere();
    expect(said()).toEqual(was);
  });
  it("not when only its name changes, and not when a yes moves it", () => {
    asks(offer("sams", sam, "13:00"));
    const e = getState().events[0];
    changePlan(e, { ...e, title: "Supper" });
    expect(said()).toEqual({ sams: {} });
    movePlan(getState().events[0], { ...getState().events[0], start: at("10:00"), end: at("12:00") });
    expect(said()).toEqual({ sams: {} });
  });
});
