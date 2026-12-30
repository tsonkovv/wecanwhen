import { beforeEach, describe, expect, it } from "vitest";
import { atLocal } from "./dates";
import { sayChange, sayNo, sayYes } from "./askAnswer";
import { viewOf, waitingForMe, type Ask } from "./domain/asks";
import { emptyState, getState, replaceState, type Space, type State } from "./store";

const HOME = "home", H = 3_600_000, NOW = atLocal("2026-12-30", "10:00");
const home: Space = { id: HOME, name: "Home", kind: "couple", owner: "tom", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: "tom", name: "Tom", account: true }] };
const fri = { start: atLocal("2027-01-01", "19:00"), end: atLocal("2027-01-01", "21:00") }, sat = { start: fri.start + 24 * H, end: fri.end + 24 * H };
const ask = (over: Partial<Ask> = {}): Ask => ({ id: "a1", spaceId: HOME, kind: "event", items: ["e1"], by: "tom", at: NOW - H, ...over });
const start = (over: Partial<State>) => replaceState({ ...emptyState(), spaces: [home], ...over });
const waiting = () => waitingForMe(getState(), NOW, true);
const first = () => waiting()[0];
/** Answers, looks, and takes it back: everything is as it was. */
const andBack = (r: { undo: () => void }, was: State) => { r.undo(); const { activity: _a, ...now } = getState(), { activity: _b, ...then } = was; void _a; void _b; expect(now).toEqual(then); };

describe("one tap for an answer (WCW-259)", () => {
  describe("a plan", () => {
    const pizza = { id: "e1", spaceId: HOME, title: "Pizza", ...fri, allDay: false, rsvp: { tom: "going" as const } };
    beforeEach(() => start({ events: [pizza], asks: [ask()] }));

    it("yes: I'm going", () => {
      const was = getState(), r = sayYes(getState(), first());
      expect(getState().events[0].rsvp).toEqual({ tom: "going", me: "going" });
      expect(waiting()).toEqual([]);
      andBack(r, was);
    });
    it("no: I can't", () => {
      const was = getState(), r = sayNo(getState(), first());
      expect(getState().events[0].rsvp).toEqual({ tom: "going", me: "no" });
      andBack(r, was);
    });
    it("change: offers another time and leaves the plan where it is", () => {
      const was = getState(), r = sayChange(getState(), first(), sat);
      expect(getState().events[0]).toEqual(pizza);
      expect(getState().asks[1]).toMatchObject({ by: "me", items: ["e1"], ...sat });
      expect(waiting()).toEqual([]);
      andBack(r, was);
    });
  });

  describe("another time somebody offers for my plan", () => {
    const pizza = { id: "e1", spaceId: HOME, title: "Pizza", ...fri, allDay: false, rsvp: { me: "going" as const } };
    beforeEach(() => start({ events: [pizza], asks: [ask({ by: "me", at: NOW - 2 * H }), ask({ id: "a2", ...sat })] }));

    it("yes moves the plan there, and both are in", () => {
      const was = getState(), r = sayYes(getState(), first());
      expect(getState().events[0]).toMatchObject({ ...sat, rsvp: { me: "going" } });
      expect(viewOf(getState(), getState().asks[0], NOW, true)).toMatchObject({ said: { tom: "yes" }, waiting: [] });
      expect(waiting()).toEqual([]);
      andBack(r, was);
    });
    it("no leaves it, and my own question stands again", () => {
      const was = getState(), r = sayNo(getState(), first());
      expect(getState().events[0]).toEqual(pizza);
      expect(viewOf(getState(), getState().asks[0], NOW, true)?.waiting).toEqual(["tom"]);
      andBack(r, was);
    });
    it("change moves it to a third time and asks again", () => {
      const sun = { start: sat.start + 24 * H, end: sat.end + 24 * H };
      const was = getState(), r = sayChange(getState(), first(), sun);
      expect(getState().events[0]).toMatchObject(sun);
      expect(viewOf(getState(), getState().asks[0], NOW, true)?.waiting).toEqual(["tom"]);
      expect(waiting()).toEqual([]);
      andBack(r, was);
    });
  });

  describe("a task", () => {
    const bins = { id: "t1", spaceId: HOME, title: "Bins", due: "2027-01-03", done: false, createdAt: 0, note: "Blue one", by: "tom" };
    beforeEach(() => start({ tasks: [bins], asks: [ask({ kind: "task", items: ["t1"] })] }));

    it("yes: it is mine", () => {
      const was = getState(), r = sayYes(getState(), first());
      expect(getState().tasks[0]).toMatchObject({ assignee: "me", due: "2027-01-03", note: "Blue one" });
      expect(getState().asks[0].answers).toEqual({ me: "yes" });
      andBack(r, was);
    });
    it("change: another day", () => {
      const was = getState(), r = sayChange(getState(), first(), { day: "2027-01-04" });
      expect(getState().tasks[0]).toMatchObject({ due: "2027-01-04", note: "Blue one", assignee: "me" });
      expect(getState().asks[0].answers).toEqual({ me: "change" });
      andBack(r, was);
    });
    it("no: not me, and it isn't left on me", () => {
      start({ tasks: [{ ...bins, assignee: "me" }], asks: [ask({ kind: "task", items: ["t1"] })] });
      const was = getState(), r = sayNo(getState(), first());
      expect(getState().tasks[0].assignee).toBeUndefined();
      expect(getState().asks[0].answers).toEqual({ me: "no" });
      andBack(r, was);
    });
  });

  describe("things to buy", () => {
    const item = (id: string, title: string, qty?: string) => ({ id, spaceId: HOME, title, done: false, createdAt: 0, ...(qty ? { qty } : {}) });
    beforeEach(() => start({ shopping: [item("s1", "Milk", "2"), item("s2", "Bread")], asks: [ask({ kind: "shopping", items: ["s1", "s2"] })] }));

    it("yes: I'll get it", () => {
      const was = getState(), r = sayYes(getState(), first());
      expect(getState().asks[0].answers).toEqual({ me: "yes" });
      expect(getState().shopping).toEqual(was.shopping);
      andBack(r, was);
    });
    it("change: the words of the list itself", () => {
      const was = getState(), r = sayChange(getState(), first(), { items: "3 oat milk" });
      expect(getState().shopping.map((x) => [x.title, x.qty])).toEqual([["oat milk", "3"]]);
      andBack(r, was);
      sayChange(getState(), first(), { items: "2 Milk, Bread, eggs" });
      expect(getState().shopping.map((x) => x.title)).toEqual(["Milk", "Bread", "eggs"]);
    });
  });

  it("a poll: a tap on an answer is my vote; another answer goes in with it", () => {
    start({ polls: [{ id: "p1", spaceId: HOME, question: "Dinner?", createdAt: 0, options: [{ id: "o1", label: "Pizza", votes: ["tom"] }, { id: "o2", label: "Sushi", votes: [] }] }], asks: [ask({ kind: "poll", items: ["p1"] })] });
    const was = getState();
    const r = sayYes(was, first(), "o2");
    expect(getState().polls[0].options[1].votes).toEqual(["me"]);
    expect(waiting()).toEqual([]);
    andBack(r, was);
    const t = sayChange(getState(), first(), { answer: "Ramen" });
    expect(getState().polls[0].options.map((o) => [o.label, o.votes])).toEqual([["Pizza", ["tom"]], ["Sushi", []], ["Ramen", ["me"]]]);
    andBack(t, was);
    andBack(sayNo(getState(), first()), was);
  });

  it("a cost: another amount is split the same way, and whoever added it is asked about it", () => {
    start({ expenses: [{ id: "c1", spaceId: HOME, title: "Rent", paidBy: "tom", currency: "CZK", totalMinor: 450000, date: "2026-12-30", shares: [{ memberId: "me", amountMinor: 225000 }, { memberId: "tom", amountMinor: 225000 }] }], asks: [ask({ kind: "expense", items: ["c1"] })] });
    const was = getState(), r = sayChange(was, first(), { minor: 420000 });
    const [c] = getState().expenses;
    expect([c.totalMinor, c.shares.map((x) => x.amountMinor), c.paidBy]).toEqual([420000, [210000, 210000], "tom"]);
    expect(getState().asks.at(-1)).toMatchObject({ by: "me", kind: "expense", items: [c.id] });
    expect(waiting()).toEqual([]);
    r.undo();
    expect(getState().expenses[0]).toMatchObject({ totalMinor: 450000 });
    expect(waiting()).toHaveLength(1);
    sayYes(getState(), first());
    expect(getState().asks[0].answers).toEqual({ me: "yes" });
  });

  it("says nothing about something that is gone meanwhile", () => {
    start({ tasks: [{ id: "t1", spaceId: HOME, title: "Bins", done: false, createdAt: 0 }], asks: [ask({ kind: "task", items: ["t1"] })] });
    const v = first();
    replaceState({ ...getState(), tasks: [] });
    const was = getState();
    expect(sayYes(getState(), v).gone).toBe(true);
    expect(getState()).toBe(was);
  });
});
