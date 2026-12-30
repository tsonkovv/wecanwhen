import { beforeEach, describe, expect, it } from "vitest";
import { atLocal, daysFrom, isoFromMs } from "./dates";
import { correctCost, sayChange, sayNo, sayYes } from "./askAnswer";
import { takenOffers, viewOf, waitingForMe, type Ask } from "./domain/asks";
import { actions, emptyState, getState, replaceState, type Space, type State } from "./store";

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
      expect(getState().events[0]).toMatchObject({ ...sat, rsvp: { me: "going", tom: "going" } });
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

  describe("another time for a plan that isn’t mine to move (WCW-260)", () => {
    const dinner = { id: "e1", spaceId: HOME, title: "Dinner", ...fri, allDay: false, rsvp: { me: "going" as const, tom: "going" as const } }, short = { start: fri.start, end: fri.start + H / 2 };
    const sun = { start: sat.start + 24 * H, end: sat.end + 24 * H };
    it.each<[string, Ask[]]>([["nobody asked about it first", []], ["Tom did", [ask({ at: NOW - 2 * H })]]])("change is my time for theirs, and the plan waits for a yes: %s", (_, before) => {
      start({ events: [dinner], asks: [...before, ask({ id: "a2", ...short, why: "low_battery" })] });
      const was = getState(), v = waiting().find((x) => x.ask.id === "a2")!, r = sayChange(getState(), v, sun);
      expect(getState().events[0]).toEqual(dinner);
      expect(getState().asks.at(-1)).toMatchObject({ by: "me", kind: "event", items: ["e1"], ...sun });
      expect(getState().asks.at(-1)!.why).toBeUndefined();
      expect(getState().asks.find((a) => a.id === "a2")!.answers).toEqual({ me: "change" });
      expect(viewOf(getState(), getState().asks.at(-1)!, NOW, true)?.waiting).toEqual(["tom"]);
      expect(waiting()).toEqual([]);
      andBack(r, was);
    });

    it("in a group it moves with the last yes", () => {
      const trio: Space = { ...home, kind: "friends", members: [...home.members, { id: "ida", name: "Ida", account: true }] };
      const offer = ask({ id: "a2", ...short });
      start({ spaces: [trio], events: [dinner], asks: [offer] });
      const was = getState(), r = sayYes(getState(), first());
      expect(getState().events[0]).toEqual(dinner);
      expect(getState().asks[0].answers).toEqual({ me: "yes" });
      andBack(r, was);
      start({ spaces: [trio], events: [dinner], asks: [{ ...offer, answers: { ida: "yes" } }] });
      sayYes(getState(), first());
      expect(getState().events[0]).toMatchObject(short);
    });
  });

  describe("my answer taken off again, at a time I had said yes to or offered", () => {
    const dinner = { id: "e1", spaceId: HOME, title: "Dinner", ...sat, allDay: false, rsvp: { me: "going" as const, tom: "going" as const } }, off = () => actions.answerEvent("e1", null);
    it("my yes to it goes too, so that no other phone counts me in", () => {
      start({ events: [dinner], asks: [ask({ id: "a2", ...sat, answers: { me: "yes" } }), ask({ id: "a3", start: sat.start, end: sat.end + H, answers: { me: "yes" } })] });
      off();
      expect(getState().asks.map((a) => a.answers)).toEqual([undefined, { me: "yes" }]);
      expect(takenOffers(getState(), NOW)).toEqual([]);
      // Another answer is one, and nothing has to go for it.
      start({ events: [dinner], asks: [ask({ id: "a2", ...sat, answers: { me: "yes" } })] });
      actions.answerEvent("e1", "maybe");
      expect(getState().asks[0].answers).toEqual({ me: "yes" });
    });
    it("a time of mine goes once everybody who said yes to it has their own answer down", () => {
      for (const [rsvp, left] of [[dinner.rsvp, 0], [{ me: "going" as const }, 1]] as const) {
        start({ events: [{ ...dinner, rsvp }], asks: [ask({ id: "a2", by: "me", ...sat, answers: { tom: "yes" } })] });
        off();
        expect(getState().asks).toHaveLength(left);
      }
    });
  });

  it("a plan of whole days stays one: the same number of days, from another day on", () => {
    const trip = { id: "e1", spaceId: HOME, title: "Ski", start: atLocal("2027-02-03", "00:00"), end: atLocal("2027-02-06", "00:00"), allDay: true, rsvp: { me: "going" as const } };
    const to = daysFrom("2027-02-10", trip);
    expect([isoFromMs(to.start), isoFromMs(to.end - 1)]).toEqual(["2027-02-10", "2027-02-12"]);
    start({ events: [trip], asks: [ask({ by: "me", at: NOW - 2 * H }), ask({ id: "a2", ...to })] });
    sayYes(getState(), first());
    expect(getState().events[0]).toMatchObject({ ...to, allDay: true });
    start({ events: [trip], asks: [ask({ by: "me", at: NOW - 2 * H }), ask({ id: "a2", ...to })] });
    const third = daysFrom("2027-02-17", trip);
    sayChange(getState(), first(), third);
    expect(getState().events[0]).toMatchObject({ ...third, allDay: true });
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

  describe("a longer list", () => {
    const item = (id: string, title: string, done = false) => ({ id, spaceId: HOME, title, done, createdAt: 0 });
    beforeEach(() => start({ shopping: [item("s1", "Milk"), item("s2", "Eggs"), item("s3", "Bread"), item("s4", "Salt", true)], asks: [ask({ kind: "shopping", items: ["s1", "s2", "s3", "s4"] })] }));
    const now = () => getState().shopping.map((x) => [x.id, x.title]);
    it("one taken out: the others stay the ones they were", () => {
      const was = getState(), r = sayChange(was, first(), { items: "Milk, Bread" });
      expect(now()).toEqual([["s1", "Milk"], ["s3", "Bread"], ["s4", "Salt"]]);
      r.undo();
      expect(now().sort()).toEqual([["s1", "Milk"], ["s2", "Eggs"], ["s3", "Bread"], ["s4", "Salt"]]);
      expect(getState().asks).toEqual(was.asks);
    });
    it("one written differently is that one, wherever it stands", () => {
      sayChange(getState(), first(), { items: "bread, Oat milk, Eggs" });
      expect(now()).toEqual([["s1", "Oat milk"], ["s2", "Eggs"], ["s3", "Bread"], ["s4", "Salt"]]);
    });
  });

  it("a cost put right in the form is asked about again, by whoever put it right", () => {
    const c = { id: "c1", spaceId: HOME, title: "Rent", paidBy: "me", currency: "CZK" as const, totalMinor: 450000, date: "2026-12-30", shares: [{ memberId: "me", amountMinor: 225000 }, { memberId: "tom", amountMinor: 225000 }] };
    start({ expenses: [c], asks: [ask({ by: "me", kind: "expense", items: ["c1"], answers: { tom: "no" } })] });
    const r = correctCost("c1", { ...c, id: undefined, totalMinor: 420000 })!;
    expect(getState().asks).toMatchObject([{ by: "me", items: [r.id] }]);
    expect(getState().asks[0].answers).toBeUndefined();
    r.undo();
    expect(getState().expenses).toEqual([c]);
    expect(getState().asks).toMatchObject([{ by: "me", items: ["c1"] }]);
    start({ expenses: [c] });
    correctCost("c1", { ...c, id: undefined, totalMinor: 1 });
    expect(getState().asks).toEqual([]);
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
