import { describe, expect, it } from "vitest";
import { fmtDayShort, fmtTime } from "./dates";
import { spaceNext } from "./spaceNext";
import { emptyState, ME, type State } from "./store";

// Local wall-clock instants, so the test holds in any time zone.
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const today = "2026-12-24";
const now = at(24, 10);

const plan = (title: string, start: number, end: number, allDay = false, spaceId = "home") => ({ id: title, spaceId, title, start, end, allDay });
const poll = (id: string, votes: string[], extra = {}) => ({ id, spaceId: "home", question: id, options: [{ id: "a", label: "A", votes }], createdAt: 0, ...extra });
const next = (part: Partial<State>) => spaceNext({ ...emptyState(), ...part }, "home", today, now);
const t = (d: number, h: number) => fmtTime(at(d, h));

describe("spaceNext: what comes next in a space, on the Spaces list (WCW-226)", () => {
  it("names the space's next plan with its day and time", () => {
    const events = [plan("Cinema", at(26, 20), at(26, 22)), plan("Dinner", at(25, 19), at(25, 20)), plan("Climbing", at(24, 17), at(24, 18), false, "crew")];
    expect(next({ events })).toBe(`Tomorrow, ${t(25, 19)} · Dinner`);
    expect(next({ events: events.slice(0, 1) })).toBe(`${fmtDayShort(at(26, 20))}, ${t(26, 20)} · Cinema`);
  });
  it("says today for a plan later today and for one that is running", () => {
    expect(next({ events: [plan("Dinner", at(24, 19), at(24, 20))] })).toBe(`Today, ${t(24, 19)} · Dinner`);
    expect(next({ events: [plan("Brunch", at(24, 9), at(24, 11))] })).toBe(`Today, ${t(24, 9)} · Brunch`);
    expect(next({ events: [plan("Brunch", at(24, 8), at(24, 9))] })).toBeNull(); // over by now
  });
  it("leaves the time out for a plan that lasts all day, and a trip under way is today", () => {
    expect(next({ events: [plan("Trip", at(25, 0), at(27, 0), true)] })).toBe("Tomorrow · Trip");
    expect(next({ events: [plan("Trip", at(22, 0), at(27, 0), true)] })).toBe("Today · Trip");
    expect(next({ events: [plan("Cabin", at(23, 16), at(26, 11))] })).toBe("Today · Cabin"); // it began at four yesterday, not today
  });
  it("puts a vote people wait for before a plan more than a week away", () => {
    const polls = [poll("When?", ["jamie"])];
    const ski = plan("Ski trip", new Date(2027, 0, 16, 9).getTime(), new Date(2027, 0, 17, 9).getTime());
    expect(next({ polls, events: [ski] })).toBe("1 poll is waiting for your vote");
    expect(next({ polls, events: [ski, plan("Dinner", at(25, 19), at(25, 20))] })).toBe(`Tomorrow, ${t(25, 19)} · Dinner`);
    expect(next({ events: [ski] })).toBe(`${fmtDayShort(ski.start)}, ${fmtTime(ski.start)} · Ski trip`);
  });
  it("counts only this space's open polls you haven't voted in", () => {
    const polls = [poll("a", []), poll("b", []), poll("mine", [ME]), poll("decided", [], { confirmedOptionId: "a" }), poll("closed", [], { deadline: "2026-12-23" }), { ...poll("other", []), spaceId: "crew" }];
    expect(next({ polls })).toBe("2 polls are waiting for your vote");
  });
  it("signed in, a space the account doesn't have says so before anything else (WCW-237)", () => {
    const events = [plan("Dinner", at(25, 19), at(25, 20))];
    expect(next({ events, cloud: { userId: "u", me: {} } })).toBe("Only on this device");
    expect(next({ events, cloud: { userId: "u", me: { home: "m" } } })).toBe(`Tomorrow, ${t(25, 19)} · Dinner`);
  });
  it("says nothing when nothing comes next", () => {
    expect(next({})).toBeNull();
  });
});
