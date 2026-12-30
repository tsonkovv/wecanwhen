import { describe, expect, it } from "vitest";
import { daysFound, daysToNext, logRow, logsSomething, logStreak, mergeDays, nextReward, readLogStore, REWARDS } from "./logStreak";

/** Days before a Thursday: d(0) is today. */
const TODAY = "2026-12-24";
const d = (ago: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - ago * 86_400_000).toISOString().slice(0, 10);
const range = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => d(from - i));

describe("logging streak", () => {
  it("counts the days in a row you logged something, today still open", () => {
    expect(logStreak(range(3, 1), TODAY)).toMatchObject({ days: 3, today: false });
    expect(logStreak(range(3, 0), TODAY)).toMatchObject({ days: 4, today: true });
    expect(logStreak([], TODAY)).toMatchObject({ days: 0, today: false, best: 0 });
  });

  it("counts a day once, in any order, and never a day that hasn't come", () => {
    expect(logStreak([d(0), d(1), d(1), d(-1), d(-2)], TODAY).days).toBe(2);
  });

  it("covers one missed day with the day off you start with; the covered day adds nothing", () => {
    const st = logStreak([d(4), d(3), d(1)], TODAY);
    expect(st.days).toBe(3);
    expect(st.off).toBe(0);
    expect(logRow(st, TODAY, 5).map((x) => x.mark)).toEqual(["logged", "logged", "off", "logged", "open"]);
  });

  it("a low-battery day is a day off that costs none (WCW-260)", () => {
    const st = logStreak([d(6), d(5), d(3), d(1)], TODAY, { rest: [d(2)] }); // d(4) uses the day off, d(2) was a low-battery day
    expect(st).toMatchObject({ days: 4, off: 0 });
    expect(logRow(st, TODAY, 7).map((x) => x.mark)).toEqual(["logged", "logged", "off", "logged", "off", "logged", "open"]);
    expect(logStreak([d(5)], TODAY, { rest: [d(4), d(3), d(2), d(1)] })).toMatchObject({ days: 1, off: 1 });
    expect(logStreak([], TODAY, { rest: [d(2)] }).days).toBe(0);
  });

  it("starts again quietly when no day off is left", () => {
    expect(logStreak([d(6), d(5), d(3), d(1)], TODAY).days).toBe(1); // d(4) covered, d(2) not: d(1) is day one
    expect(logStreak([d(5), d(4)], TODAY)).toMatchObject({ days: 0, best: 2, off: 1 }); // d(3) covered, d(2) not
  });

  it("earns a day off for every seven logged days in a row, two at most", () => {
    expect(logStreak(range(6, 0), TODAY).off).toBe(2);
    expect(logStreak(range(27, 0), TODAY).off).toBe(2);
    // Used one, then seven more logged days bring it back.
    expect(logStreak([...range(20, 14), ...range(12, 8)], d(8)).off).toBe(1);
    expect(logStreak([...range(20, 14), ...range(12, 6)], d(6)).off).toBe(2);
  });

  it("keeps the longest run after a new one starts", () => {
    expect(logStreak([...range(30, 20), d(1), d(0)], TODAY)).toMatchObject({ days: 2, best: 11 });
    // Older days may be gone from the device by now: what it remembered still stands.
    expect(logStreak([d(0)], TODAY, { best: 41, earned: { 3: "2026-01-03" } })).toMatchObject({ days: 1, best: 41, earned: { 3: "2026-01-03" } });
  });
});

describe("rewards", () => {
  it("come at 3, 7, 14, 30, 60 and 100 days, dated the day you got there", () => {
    expect(REWARDS.map((r) => r.at)).toEqual([3, 7, 14, 30, 60, 100]);
    expect(logStreak(range(9, 0), TODAY).earned).toEqual({ 3: d(7), 7: d(3) });
    expect(Object.keys(logStreak(range(120, 0), TODAY).earned)).toHaveLength(6);
  });

  it("stay when the run ends, with the date you first earned them", () => {
    expect(logStreak([...range(40, 38), ...range(5, 0)], TODAY).earned).toEqual({ 3: d(38) });
  });

  it("names the next one you don't have yet, and how far it is", () => {
    const at = (days: string[]) => { const st = logStreak(days, TODAY); return [nextReward(st)?.id, daysToNext(st)]; };
    expect(at([])).toEqual(["sprout", 3]);
    expect(at(range(11, 0))).toEqual(["lantern", 2]);
    expect(at([...range(40, 34), d(0)])).toEqual(["lantern", 13]); // seven once, now on day one
    expect(at(range(120, 0))).toEqual([undefined, null]);
  });
});

describe("what counts as logging", () => {
  type Item = { id: string; done?: boolean };
  const none: Item[] = [];
  const base = { spaces: [{}], events: none, availability: none, tasks: [{ id: "t", done: false }] as Item[], shopping: none, notes: none, polls: none, expenses: none, settlements: none, budgets: none, meals: none, mealTemplates: none };
  const changed = (x: object) => ({ ...base, ...x });
  it("adding, changing or ticking something off", () => {
    expect(logsSomething(base, { ...base, events: [{ id: "e" }] })).toBe(true);
    expect(logsSomething(base, changed({ tasks: [{ id: "t", done: true }] }))).toBe(true);
    expect(logsSomething(base, { ...base, availability: [{ id: "a" }] })).toBe(true);
    expect(logsSomething(base, { ...base, budgets: [{ id: "b" }] })).toBe(true);
  });
  it("not removing things, the history on its own, your profile, which space you look at, or the spaces themselves", () => {
    expect(logsSomething(base, { ...base, tasks: [] })).toBe(false);
    expect(logsSomething(base, changed({ activity: [{ id: "x" }] }))).toBe(false);
    expect(logsSomething(base, changed({ profile: { name: "Ola" } }))).toBe(false);
    expect(logsSomething(base, changed({ activeSpaceId: "s" }))).toBe(false);
    expect(logsSomething(base, changed({ spaces: [{}, {}], tasks: [{ id: "t", done: false }] }))).toBe(false);
    expect(logsSomething(base, base)).toBe(false);
  });
});

describe("days already in your planner", () => {
  const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  it("are the ones you added, ticked or changed something on, never someone else's", () => {
    const found = daysFound({
      tasks: [{ by: "me", createdAt: at(d(9)) }, { by: "jamie", createdAt: at(d(8)), doneBy: "me", doneAt: at(d(7)) }],
      shopping: [{ addedBy: "me", createdAt: at(d(6)), editedBy: "jamie", editedAt: at(d(5)) }, { createdAt: at(d(4)) }],
      activity: [{ by: "me", at: at(d(3)), action: "edited" }, { by: "jamie", at: at(d(2)), action: "added" }],
    }, "me", day);
    expect(found).toEqual([d(9), d(7), d(6), d(3)]);
  });
  it("leave out the days you only took things away", () => {
    const only = (action: string) => daysFound({ tasks: [], shopping: [], activity: [{ by: "me", at: at(d(1)), action }] }, "me", day);
    expect(only("removed")).toEqual([]);
    expect(only("cleared")).toEqual([]);
    expect(only("reopened")).toEqual([]);
    expect(only("bought")).toEqual([d(1)]);
  });
  it("join the ones this device noted, sorted, each once", () => {
    const have = [d(5), d(3)];
    expect(mergeDays(have, [d(4), d(3)], TODAY)).toEqual([d(5), d(4), d(3)]);
    expect(mergeDays(have, [d(3)], TODAY)).toBe(have); // nothing new: the same list
    expect(mergeDays([], [d(0), d(-1), d(5000)], TODAY)).toEqual([d(0)]); // never tomorrow, nor ages ago
  });
});

describe("what the device keeps", () => {
  it("reads back only what makes sense", () => {
    expect(readLogStore(null)).toEqual({ days: [], best: 0, earned: {}, seen: [] });
    expect(readLogStore("{oops")).toEqual({ days: [], best: 0, earned: {}, seen: [] });
    expect(readLogStore(JSON.stringify({ days: [d(1), 4, "yesterday"], best: -3, earned: { 7: d(1), 8: d(1), 3: "soon" }, seen: [7, "x", 9] })))
      .toEqual({ days: [d(1)], best: 0, earned: { 7: d(1) }, seen: [7] });
  });
});
