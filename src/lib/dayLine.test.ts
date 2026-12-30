import { describe, expect, it } from "vitest";
import { fmtTime } from "./dates";
import { dayLine } from "./dayLine";
import { emptyState, ME, type State } from "./store";

// Local wall-clock instants, so the test holds in any time zone.
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const today = "2026-12-24";
const now = at(24, 10);

const plan = (title: string, start: number, end: number, allDay = false, spaceId = "home") => ({ id: title, spaceId, title, start, end, allDay });
const todo = (title: string, due?: string, extra = {}) => ({ id: title, spaceId: "home", title, due, done: false, createdAt: 0, ...extra });
const poll = (id: string, votes: string[], extra = {}) => ({ id, spaceId: "home", question: id, options: [{ id: "a", label: "A", votes }], createdAt: 0, ...extra });
const state = (part: Partial<State>): State => ({ ...emptyState(), ...part });
// The clock follows the reader's own format ("19:00", "7:00 PM").
const t = (h: number, m = 0) => fmtTime(at(24, h, m));
const line = (part: Partial<State>) => dayLine(state(part), today, now);

describe("dayLine: what today holds, under the greeting (WCW-226)", () => {
  it("names the next plan of the day with its time", () => {
    expect(line({ events: [plan("Cinema", at(24, 21), at(24, 23)), plan("Dinner", at(24, 19), at(24, 20))] })).toBe(`Today at ${t(19)}: Dinner.`);
  });
  it("says until when, while a plan is running", () => {
    expect(line({ events: [plan("Brunch", at(24, 9), at(24, 11, 30))] })).toBe(`Until ${t(11, 30)}: Brunch.`);
  });
  it("adds no full stop after a title that ends with a mark of its own", () => {
    expect(line({ events: [plan("Sushi?", at(24, 19), at(24, 20))] })).toBe(`Today at ${t(19)}: Sushi?`);
  });
  it("puts a plan with a time before one that lasts all day", () => {
    const trip = plan("Trip", at(24, 0), at(25, 0), true);
    expect(line({ events: [trip] })).toBe("Today: Trip.");
    expect(line({ events: [trip, plan("Dinner", at(24, 19), at(24, 20))] })).toBe(`Today at ${t(19)}: Dinner.`);
  });
  it("counts the to-dos of the day that are yours or anyone's", () => {
    const tasks = [todo("Bins", today), todo("Bread", today, { assignee: ME }), todo("Theirs", today, { assignee: "jamie" }), todo("Done", today, { done: true }), todo("Later", "2026-12-26"), todo("Someday")];
    expect(line({ tasks })).toBe("2 tasks for today.");
    expect(line({ tasks: tasks.slice(0, 1) })).toBe("1 task for today.");
  });
  it("adds one more fact after a plan, never a list", () => {
    const events = [plan("Dinner", at(24, 19), at(24, 20))];
    expect(line({ events, tasks: [todo("Bins", today)], polls: [poll("When?", [])] })).toBe(`Today at ${t(19)}: Dinner. 1 task for today.`);
    expect(line({ events, polls: [poll("When?", ["jamie"])] })).toBe(`Today at ${t(19)}: Dinner. 1 poll is waiting for your vote.`);
  });
  it("counts only polls that are open and still need you", () => {
    const polls = [poll("a", []), poll("b", ["jamie"]), poll("mine", [ME]), poll("decided", [], { confirmedOptionId: "a" }), poll("closed", [], { deadline: "2026-12-23" })];
    expect(line({ polls })).toBe("2 polls are waiting for your vote.");
  });
  it("says so when the day is empty but the planner isn't", () => {
    expect(line({ events: [plan("Dinner", at(26, 19), at(26, 20))] })).toBe("Nothing planned today.");
    expect(line({ events: [plan("Brunch", at(24, 8), at(24, 9))] })).toBe("Nothing else planned today."); // over by now
  });
  it("stays quiet in an empty planner", () => {
    expect(line({})).toBeNull();
  });
  it("follows the space picked on the page", () => {
    const events = [plan("Dinner", at(24, 19), at(24, 20)), plan("Climbing", at(24, 17), at(24, 18), false, "crew")];
    expect(dayLine(state({ events, activeSpaceId: "home" }), today, now)).toBe(`Today at ${t(19)}: Dinner.`);
  });
  it("leaves out what the card right under it shows, and says nothing rather than “nothing planned” (WCW-261)", () => {
    const s = state({ events: [plan("Dinner", at(24, 19), at(24, 20)), plan("Dentist", at(24, 17), at(24, 18), false, "mine")], tasks: [todo("Bins", today)] });
    const under = { plan: (e: { spaceId: string }) => e.spaceId === "home", task: () => true };
    expect(dayLine(s, today, now, under)).toBe(`Today at ${t(17)}: Dentist.`);
    expect(dayLine({ ...s, events: s.events.slice(0, 1) }, today, now, under)).toBeNull();
    expect(dayLine({ ...s, events: [], tasks: [] , polls: [poll("mine", [ME])] }, today, now, under)).toBe("Nothing planned today.");
  });
});
