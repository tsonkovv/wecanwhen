import { describe, expect, it } from "vitest";
import { dayRows, joinedSpaces, type DayTakes } from "./dayRows";
import { emptyState, ME, type ShopItem, type Space, type State, type Task } from "./store";

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const today = "2026-12-24", now = at(24, 18);
const space = (id: string, kind: Space["kind"], others: { id: string; account?: boolean }[]): Space => ({ id, name: id, kind, owner: ME, createdAt: 0, members: [{ id: ME, name: "Alex" }, ...others.map((o) => ({ name: o.id, ...o }))] });
const home = space("home", "household", [{ id: "sam", account: true }]), crew = space("crew", "friends", [{ id: "noor", account: true }]), own = space("own", "personal", []), waiting = space("wait", "couple", [{ id: "ana" }]);
const plan = (id: string, start: number, end: number, more = {}) => ({ id, spaceId: "home", title: id, start, end, allDay: false, ...more });
const todo = (id: string, due?: string, more: Partial<Task> = {}): Task => ({ id, spaceId: "home", title: id, due, done: false, createdAt: 0, ...more });
const item = (id: string, spaceId = "home"): ShopItem => ({ id, spaceId, title: id, done: false, createdAt: 0 });
const ALL: DayTakes = { tasks: true, chores: true, shopping: true };
const state = (part: Partial<State>): State => ({ ...emptyState(), spaces: [home, crew, own, waiting], ...part });
const rows = (part: Partial<State>, takes = ALL, counted?: string) => dayRows(state(part), joinedSpaces(state(part), true), { now, today, takes, counted });
const ids = (part: Partial<State>, takes = ALL, counted?: string) => rows(part, takes, counted).map((r) => r.id);

describe("the spaces the card is about", () => {
  it("are those somebody else has really joined, in the space you look at if one is picked", () => {
    expect([...joinedSpaces(state({}), true)]).toEqual(["home", "crew"]);
    expect([...joinedSpaces(state({ activeSpaceId: "crew" }), true)]).toEqual(["crew"]);
    expect([...joinedSpaces(state({ activeSpaceId: "wait" }), true)]).toEqual([]);
    expect([...joinedSpaces(state({}), false)]).toEqual(["home", "crew", "wait"]); // a build without accounts: a name is all there can be
  });
});

describe("today's shared things, in order (WCW-261)", () => {
  it("mine and anybody's first, then somebody else's, then what was left over, then the shopping", () => {
    expect(ids({
      tasks: [todo("old", "2026-12-20"), todo("theirs", today, { assignee: "sam" }), todo("bins", today), todo("mine", today, { assignee: ME }), todo("later", "2026-12-26"), todo("someday")],
      shopping: [item("milk")],
    })).toEqual(["bins", "mine", "theirs", "old", "milk"]);
  });

  it("by the hour where one is given", () => {
    expect(ids({ tasks: [todo("any", today), todo("nine", today, { time: "21:00" }), todo("six", today, { time: "18:30" })] })).toEqual(["six", "nine", "any"]);
  });

  it("never what only I can see, what is in a space nobody has joined, or a long-term reminder", () => {
    expect(ids({
      tasks: [todo("secret", today, { private: true }), todo("own", today, { spaceId: "own" }), todo("alone", today, { spaceId: "wait" }), todo("insurance", today, { remind: { days: 30 } })],
      shopping: [item("a", "own"), item("b", "wait")],
    })).toEqual([]);
  });

  it("leaves what a card that is switched off would have shown", () => {
    const part = { tasks: [todo("once", today), todo("weekly", today, { repeat: { every: "week", interval: 1, start: today } })], shopping: [item("milk")] };
    expect(ids(part, { tasks: true, chores: false, shopping: false })).toEqual(["once", "weekly"]);
    expect(ids(part, { tasks: false, chores: true, shopping: false })).toEqual(["weekly"]);
    expect(ids(part, { tasks: false, chores: false, shopping: true })).toEqual(["milk"]);
  });

  it("a long shopping list is one row with its number, for each space", () => {
    const list = ["a", "b", "c", "d"].map((x) => item(x));
    expect(rows({ shopping: list.slice(0, 3) }).map((r) => r.kind)).toEqual(["shop", "shop", "shop"]);
    expect(rows({ shopping: [...list, item("x", "crew")] })).toEqual([{ kind: "buy", id: "buy home", spaceId: "home", n: 4, items: list }, { kind: "shop", id: "x", item: item("x", "crew") }]);
  });
});

describe("plans in it", () => {
  it("one that is on can be ticked; one still to come says when", () => {
    expect(rows({ events: [plan("late", at(24, 21), at(24, 23)), plan("on", at(24, 17), at(24, 20))] }).map((r) => [r.id, r.kind])).toEqual([["on", "now"], ["late", "later"]]);
  });

  it("not again what the countdown above says, until it has begun", () => {
    const next = plan("next", at(24, 20), at(24, 22)), two = plan("two", at(24, 22), at(24, 23));
    expect(ids({ events: [next, two] }, ALL, "next")).toEqual(["two"]);
    expect(ids({ events: [plan("next", at(24, 17), at(24, 22))] }, ALL, "next")).toEqual(["next"]);
  });

  it("not tomorrow's, one that is over, one I can't come to, or one that has its answer", () => {
    const on = plan("on", at(24, 17), at(24, 20));
    expect(ids({ events: [plan("tomorrow", at(25, 9), at(25, 10)), plan("over", at(24, 9), at(24, 10)), { ...on, rsvp: { [ME]: "no" } }] })).toEqual([]);
    expect(ids({ events: [on], activity: [{ id: "l", spaceId: "home", list: "plans", itemId: "on", title: "Plan", action: "kept", was: new Date(on.start).toISOString(), by: "sam", at: at(24, 17, 30) }] })).toEqual([]);
  });

  it("one that was answered here keeps its place while what was said stands there, also once it is over", () => {
    const first = plan("first", at(24, 16), at(24, 20)), second = plan("second", at(24, 17), at(24, 17, 30)), last = plan("last", at(24, 21), at(24, 23));
    const s = state({ events: [first, second, last], activity: [{ id: "l", spaceId: "home", list: "plans", itemId: "second", title: "Plan", action: "kept", was: new Date(second.start).toISOString(), by: ME, at: at(24, 17, 20) }] });
    const rowsWith = (stay?: ReadonlySet<string>) => dayRows(s, joinedSpaces(s, true), { now, today, takes: ALL, stay }).map((r) => r.id);
    expect(rowsWith()).toEqual(["first", "last"]);
    expect(rowsWith(new Set(["second"]))).toEqual(["first", "second", "last"]);
  });

  it("one that lasts all day, also on its second day", () => {
    expect(rows({ events: [plan("trip", at(23, 0), at(25, 0), { allDay: true })] }).map((r) => r.kind)).toEqual(["now"]);
  });
});
