import { describe, expect, it } from "vitest";
import { dayMarks } from "./dayMarks";
import { addDays } from "./dates";
import { emptyState, ME, type Space, type State } from "./store";

const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
const now = at(24, 10);
const free = (id: string, memberId: string, d: number, from: number, to: number, spaceId = "home") => ({ id, spaceId, memberId, start: at(d, from), end: at(d, to), status: "free" as const });
const space = (id: string, people: string[]): Space => ({ id, name: id, kind: "couple", createdAt: 0, owner: ME, members: people.map((p) => ({ id: p, name: p })) });
const state = (part: Partial<State>): State => ({ ...emptyState(), ...part }) as State;
const week = Array.from({ length: 7 }, (_, i) => addDays("2026-12-21", i));

describe("dayMarks: what the calendar shows on each day (WCW-226)", () => {
  it("counts plans on every day they touch, and open to-dos on the day they are due", () => {
    const m = dayMarks(state({
      events: [
        { id: "a", spaceId: "home", title: "Dinner", start: at(24, 19), end: at(24, 21), allDay: false },
        { id: "b", spaceId: "home", title: "Trip", start: at(25, 8), end: at(26, 20), allDay: false },
      ],
      tasks: [
        { id: "t", spaceId: "home", title: "Bins", due: "2026-12-24", done: false, createdAt: 0 },
        { id: "u", spaceId: "home", title: "Done", due: "2026-12-24", done: true, createdAt: 0 },
        { id: "v", spaceId: "home", title: "Someday", done: false, createdAt: 0 },
      ],
    }), week, now);
    expect(m.get("2026-12-24")).toEqual({ plans: 1, todos: 1, together: false });
    expect(m.get("2026-12-25")!.plans).toBe(1);
    expect(m.get("2026-12-26")!.plans).toBe(1);
    expect(m.get("2026-12-23")).toEqual({ plans: 0, todos: 0, together: false });
  });

  it("has no ring for a long-term reminder that still rests: that day's list hasn't got it either (WCW-224)", () => {
    const reminder = (id: string, due: string, days: number) => ({ id, spaceId: "home", title: "Car insurance", due, done: false, createdAt: 0, remind: { days } });
    const m = dayMarks(state({ tasks: [reminder("rests", "2026-12-27", 1), reminder("up", "2026-12-26", 14)] }), week, now);
    expect(m.get("2026-12-27")!.todos).toBe(0);
    expect(m.get("2026-12-26")!.todos).toBe(1);
  });

  it("marks a day once everyone in a shared space is free at the same time for an hour", () => {
    const s = { spaces: [space("home", [ME, "jamie"])], availability: [free("1", ME, 25, 17, 22), free("2", "jamie", 25, 18, 21), free("3", ME, 26, 9, 12), free("4", "jamie", 26, 14, 18)] };
    const m = dayMarks(state(s), week, now);
    expect(m.get("2026-12-25")!.together).toBe(true);
    expect(m.get("2026-12-26")!.together).toBe(false); // never at the same time
    expect(m.get("2026-12-27")!.together).toBe(false); // nobody said anything: unknown isn't free
  });

  it("leaves out what is over, and a space with only you in it", () => {
    const mine = [free("1", ME, 22, 17, 22), free("2", "jamie", 22, 17, 22)];
    expect(dayMarks(state({ spaces: [space("home", [ME, "jamie"])], availability: mine }), week, now).get("2026-12-22")!.together).toBe(false);
    expect(dayMarks(state({ spaces: [space("home", [ME])], availability: [free("1", ME, 25, 17, 22)] }), week, now).get("2026-12-25")!.together).toBe(false);
  });

  it("follows the space picked on the page", () => {
    const s = state({
      activeSpaceId: "crew",
      spaces: [space("home", [ME, "jamie"]), space("crew", [ME, "sam"])],
      availability: [free("1", ME, 25, 17, 22), free("2", "jamie", 25, 17, 22)],
      events: [{ id: "a", spaceId: "home", title: "Dinner", start: at(24, 19), end: at(24, 21), allDay: false }],
    });
    expect(dayMarks(s, week, now).get("2026-12-25")!.together).toBe(false);
    expect(dayMarks(s, week, now).get("2026-12-24")!.plans).toBe(0);
    expect(dayMarks({ ...s, activeSpaceId: "home" }, week, now).get("2026-12-25")!.together).toBe(true);
  });

  it("covers a whole month in one go", () => {
    const month = Array.from({ length: 31 }, (_, i) => addDays("2026-12-01", i));
    const s = { spaces: [space("home", [ME, "jamie"])], availability: [free("1", ME, 31, 17, 22), free("2", "jamie", 31, 17, 22)] };
    const m = dayMarks(state(s), month, now);
    expect(m.size).toBe(31);
    expect(month.filter((d) => m.get(d)!.together)).toEqual(["2026-12-31"]);
  });
});
