import { beforeEach, describe, expect, it } from "vitest";
import { askAboutNew } from "./askNew";
import { actions, emptyState, getState, replaceState, type Space } from "./store";

const home: Space = { id: "home", name: "Home", kind: "couple", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: "tom", name: "Tom", account: true }] };
const own: Space = { ...home, id: "own", kind: "personal", members: [{ id: "me", name: "Alex" }] };
const alone: Space = { ...home, id: "alone", members: [{ id: "me", name: "Alex" }, { id: "eva", name: "Eva" }] };
beforeEach(() => replaceState({ ...emptyState(), spaces: [own, home, alone] }));

describe("saved from the form behind the card (WCW-259)", () => {
  it("asks about the plan, and I'm in", () => {
    const id = actions.addEvent({ spaceId: "home", title: "Pizza", start: 1, end: 2, allDay: false }), back = askAboutNew("event", [id], true);
    expect(getState().asks).toMatchObject([{ kind: "event", items: [id], by: "me" }]);
    expect(getState().events[0].rsvp).toEqual({ me: "going" });
    back?.();
    expect(getState().asks).toEqual([]);
  });
  it("one question about a list", () => {
    const ids = actions.addShopping("home", ["Milk", "Eggs"]);
    askAboutNew("shopping", ids, true);
    expect(getState().asks).toMatchObject([{ kind: "shopping", items: ids }]);
  });
  it("not in my own space, not where nobody has joined, not about something only I see", () => {
    expect(askAboutNew("task", [actions.addTask("own", "Bins")], true)).toBeUndefined();
    expect(askAboutNew("task", [actions.addTask("alone", "Bins")], true)).toBeUndefined();
    expect(askAboutNew("task", [actions.addTask("home", "Present", undefined, undefined, undefined, { private: true })], true)).toBeUndefined();
    expect(getState().asks).toEqual([]);
  });
});
