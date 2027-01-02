import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./domain/scoreFlag", () => ({ TOGETHER_SCORE: true }));
import { atLocal, isoFromMs } from "./dates";
import type { Activity } from "./domain/activity";
import { pauseWeek, resumeWeek } from "./kept";
import { emptyState, ME, type State } from "./store";
import { noteScore, seenScore, weekTogether } from "./weekTogether";

const today = "2026-12-30"; // a Wednesday
let n = 0;
const line = (day: string, action: Activity["action"], spaceId = "home", list: Activity["list"] = "tasks", itemId = `i${++n}`): Activity =>
  ({ id: `l${++n}`, spaceId, list, itemId, title: "x", action, by: ME, at: atLocal(day, "20:30"), ...(list === "plans" ? { was: new Date(atLocal(day, "19:00")).toISOString() } : {}) });
const state = (activity: Activity[]): State => ({ ...emptyState(), activity });
const home = new Set(["home"]);

let kept: Record<string, string>;
beforeEach(() => {
  kept = {};
  vi.useFakeTimers({ now: atLocal(today, "21:00") });
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; }, removeItem: (k: string) => { delete kept[k]; } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the week as the card and its sheet read it", () => {
  it("has this week's points, last week's and the weeks in a row", () => {
    const s = state([line("2026-12-29", "kept", "home", "plans"), line(today, "done"), line("2026-12-22", "kept", "home", "plans"), line("2026-12-21", "done")]);
    expect(isoFromMs(Date.now())).toBe(today);
    expect(weekTogether(s, home, today)).toMatchObject({ score: { total: 31 }, last: 31, run: { weeks: 2 }, isPaused: false });
  });
  it("counts the weeks in a row over every space, the points only over those in view", () => {
    const s = state([line("2026-12-29", "kept", "crew", "plans"), line("2026-12-22", "kept", "home", "plans")]);
    expect(weekTogether(s, home, today)).toMatchObject({ score: { total: 0 }, last: 30, run: { weeks: 2 } });
  });
  it("knows a paused week, and that it goes on again", () => {
    pauseWeek(today);
    expect(weekTogether(state([]), home, today).isPaused).toBe(true);
    resumeWeek("2026-12-28");
    expect(weekTogether(state([]), home, today).isPaused).toBe(false);
  });
});

describe("last week", () => {
  const plan = (day: string, over: object = {}) => ({ id: "p", spaceId: "home", title: "Dinner", start: atLocal(day, "19:00"), end: atLocal(day, "21:00"), allDay: false, ...over });
  const at = (events: object[], activity: Activity[] = []) => weekTogether({ ...state(activity), spaces: [{ id: "home", name: "Home", kind: "couple", members: [{ id: ME, name: "Alex" }, { id: "ana", name: "Ana" }] }], events } as never, home, today).isLastOpen;
  it("isn't told as one without a plan while nobody has said how its plan was", () => {
    expect(at([plan("2026-12-26")])).toBe(true);
    expect(at([plan("2026-12-26")], [line("2026-12-26", "missed", "home", "plans", "p")])).toBe(false);
    expect(at([plan("2026-12-26", { rsvp: { me: "no" } })])).toBe(false);
    expect(at([plan("2026-12-29")])).toBe(false); // this week's
    expect(at([plan("2026-12-21")])).toBe(false); // too long ago to be asked about
  });
});

describe("the number somebody saw last", () => {
  it("is kept for each view, and starts over with the week", () => {
    expect(seenScore("all", today)).toBeUndefined();
    noteScore("all", today, 12);
    noteScore("home", today, 4);
    expect([seenScore("all", today), seenScore("home", "2026-12-28")]).toEqual([12, 4]);
    expect(seenScore("all", "2027-01-04")).toBeUndefined();
    noteScore("home", "2027-01-04", 1);
    expect(seenScore("all", today)).toBeUndefined();
  });
  it("shrugs at damaged storage", () => {
    kept["wcw-score-seen"] = "{oops";
    expect(seenScore("all", today)).toBeUndefined();
  });
});
