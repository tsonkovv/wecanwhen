import { describe, expect, it } from "vitest";
import { trimActivity, type Activity } from "./activity";
import { PLAN_POINTS, SHOP_CAP, weekScore } from "./score";

const H = 3_600_000, DAY = 24 * H;
/** Monday 11 January 2027, midnight. */
const MON = Date.parse("2027-01-11T00:00:00Z"), WEEK = "2027-01-11";
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
let n = 0;
const line = (action: Activity["action"], at: number, over: Partial<Activity> = {}): Activity => ({ id: `l${String(n++).padStart(6, "0")}`, spaceId: "s", list: action === "bought" || action === "unbought" ? "shopping" : "tasks", itemId: "i", title: "Bins", action, by: "me", at, ...over });
const plan = (action: Activity["action"], at: number, start: number, over: Partial<Activity> = {}) => line(action, at, { list: "plans", itemId: "p", title: "Plan", was: new Date(start).toISOString(), ...over });
const score = (lines: Activity[], week = WEEK, spaces = ["s"]) => weekScore(lines, new Set(spaces), week, dayOf);
const total = (lines: Activity[], week = WEEK) => score(lines, week).total;

describe("the week's points (WCW-261)", () => {
  it("an evening together is worth most, a tick is worth one, by whoever", () => {
    const fri = MON + 4 * DAY + 19 * H;
    const s = score([line("done", MON + 9 * H), line("done", MON + 10 * H, { itemId: "j", by: "ana" }), line("bought", MON + DAY), plan("kept", fri + 3 * H, fri)]);
    expect(s.total).toBe(2 + 1 + PLAN_POINTS);
    expect(s.days.map((d) => d.points)).toEqual([2, 1, 0, 0, PLAN_POINTS, 0, 0]);
    expect(s.days.map((d) => d.together)).toEqual([false, false, false, false, true, false, false]);
    expect(s.days[0].day).toBe(WEEK);
    expect(score([line("done", MON), plan("kept", MON + H, MON)]).days[0]).toEqual({ day: WEEK, points: PLAN_POINTS + 1, ticks: 1, together: true });
  });

  it("nothing is ever taken away for what didn't happen or was moved", () => {
    const fri = MON + 4 * DAY;
    expect(total([line("done", MON), plan("missed", fri + H, fri), plan("moved", fri + H, fri, { itemId: "q" })])).toBe(1);
  });

  it("a plan counts in the week it was in, also when somebody says so days later", () => {
    const sun = MON + 6 * DAY + 18 * H, told = MON + 8 * DAY;
    expect(total([plan("kept", told, sun)])).toBe(PLAN_POINTS);
    expect(total([plan("kept", told, sun)], "2027-01-18")).toBe(0);
  });

  it("one evening is one evening: two answers, or the same plan on two days of a week, count once", () => {
    const fri = MON + 4 * DAY;
    expect(total([plan("kept", fri + H, fri), plan("kept", fri + 2 * H, fri, { by: "ana" })])).toBe(PLAN_POINTS);
    expect(total([plan("kept", fri + H, fri), plan("kept", fri + DAY + H, fri + DAY)])).toBe(PLAN_POINTS);
    expect(total([plan("kept", fri + H, fri), plan("kept", fri + H, fri, { itemId: "q" })])).toBe(2 * PLAN_POINTS);
  });

  it("the newest answer decides, and an answer taken back takes its points with it", () => {
    const fri = MON + 4 * DAY;
    expect(total([plan("kept", fri + H, fri), plan("missed", fri + 2 * H, fri)])).toBe(0);
    expect(total([plan("missed", fri + H, fri), plan("kept", fri + 2 * H, fri)])).toBe(PLAN_POINTS);
    expect(total([plan("kept", fri + H, fri), plan("reopened", fri + 2 * H, fri)])).toBe(0);
  });

  it("one point a day for one thing, however often it is ticked", () => {
    expect(total([line("done", MON), line("undone", MON + H), line("done", MON + 2 * H)])).toBe(1);
    expect(total([line("done", MON), line("done", MON + 5 * H)])).toBe(1);
    expect(total([line("done", MON), line("done", MON + DAY)])).toBe(2); // a chore, two days
  });

  it("an un-tick takes back the tick it belongs to, not the one before it on the same day", () => {
    // a chore done in the morning, its next turn ticked by mistake in the evening
    expect(total([line("done", MON + 8 * H), line("done", MON + 20 * H), line("undone", MON + 20 * H + 1000)])).toBe(1);
    expect(total([line("done", MON + 8 * H), line("done", MON + 20 * H), line("undone", MON + 20 * H + 1000), line("undone", MON + 21 * H)])).toBe(0);
  });

  it("a plan whose day was put right counts in one week, and what is said next about it decides", () => {
    const sun = MON - DAY + 19 * H, mon = MON + 19 * H, told = MON + DAY + 9 * H;
    expect(total([plan("kept", told, sun)], "2027-01-10")).toBe(PLAN_POINTS);
    expect([total([plan("kept", told, sun), plan("kept", told + H, mon)], "2027-01-10"), total([plan("kept", told, sun), plan("kept", told + H, mon)])]).toEqual([0, PLAN_POINTS]);
    expect(total([plan("kept", told, mon), plan("missed", told + H, mon - 2 * H)])).toBe(0);
    expect(total([plan("kept", told, sun), plan("reopened", told + H, mon)], "2027-01-10")).toBe(0);
  });

  it("put right in the calendar alone, its points go with it, also into the week before", () => {
    const mon = MON + 19 * H, sun = mon - DAY, l = [plan("kept", MON + DAY, mon)], now = [{ id: "p", start: sun }], at = (week: string) => weekScore(l, new Set(["s"]), week, dayOf, now).total;
    expect([at("2027-01-10"), at(WEEK)]).toEqual([PLAN_POINTS, 0]);
    expect(weekScore(l, new Set(["s"]), WEEK, dayOf, [{ id: "p", start: mon + 7 * DAY }]).total).toBe(PLAN_POINTS); // the next one, still to come
    expect(weekScore(l, new Set(["s"]), WEEK, dayOf, []).total).toBe(PLAN_POINTS); // deleted
  });

  it("an un-tick takes the tick of that day back, or the one of the last hour over midnight", () => {
    expect(total([line("done", MON + 9 * H), line("undone", MON + 20 * H)])).toBe(0);
    expect(total([line("done", MON + 23.5 * H), line("undone", MON + 24.2 * H)])).toBe(0);
    // two days later it is simply on the list again: what was done was done
    expect(total([line("done", MON + 9 * H), line("undone", MON + 2 * DAY)])).toBe(1);
    expect(total([line("bought", MON), line("unbought", MON + 3 * DAY), line("bought", MON + 4 * DAY)])).toBe(2);
  });

  it("a big shop is worth no more than five a day in a space", () => {
    const shop = (day: number, k: number, spaceId = "s") => Array.from({ length: k }, (_, i) => line("bought", MON + day * DAY + i * 1000, { itemId: `${spaceId}${day}-${i}`, spaceId }));
    expect(total(shop(0, 30))).toBe(SHOP_CAP);
    expect(total([...shop(0, 30), ...shop(1, 3)])).toBe(SHOP_CAP + 3);
    expect(score([...shop(0, 30), ...shop(0, 30, "t")], WEEK, ["s", "t"]).total).toBe(2 * SHOP_CAP);
  });

  it("removing, clearing or renaming a done thing changes nothing", () => {
    const done = line("done", MON);
    expect(total([done, line("removed", MON + H), line("edited", MON + H), line("cleared", MON + 2 * H), line("added", MON - H)])).toBe(1);
  });

  it("only the spaces asked for, only this week", () => {
    expect(total([line("done", MON, { spaceId: "other" }), line("done", MON - 1), line("done", MON + 7 * DAY)])).toBe(0);
  });

  it("two phones that were apart agree once they have met, whatever came in first", () => {
    let seed = 7;
    const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
    const shuffled = <T,>(list: T[]) => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; };
    for (let round = 0; round < 400; round++) {
      const all: Activity[] = [], open = new Map<string, boolean>();
      let at = MON - 7 * DAY;
      for (let i = 0; i < 60; i++) {
        at += rnd(9 * H) + 1000;
        const by = rnd(2) ? "me" : "ana", k = rnd(5);
        if (k === 0) { const start = at - rnd(3 * DAY); all.push(plan((["kept", "moved", "missed", "reopened"] as const)[rnd(4)], at, start - (start % DAY), { by, itemId: `p${rnd(4)}` })); continue; }
        const shop = k > 2, itemId = `${shop ? "s" : "t"}${rnd(8)}`, was = open.get(itemId) ?? false;
        open.set(itemId, !was);
        all.push(line(shop ? (was ? "unbought" : "bought") : was ? "undone" : "done", at, { by, itemId }));
      }
      const apart = all.filter(() => rnd(2)), a = shuffled(all), b = shuffled([...apart, ...all.filter((x) => !apart.includes(x))]);
      for (const week of ["2027-01-04", WEEK]) {
        const s = score(a, week);
        expect(score(b, week)).toEqual(s);
        expect(s.total).toBe(s.days.reduce((x, d) => x + d.points, 0));
        expect(s.days.every((d) => d.points >= 0)).toBe(true);
        // What a phone lets go of after two weeks is never part of this week or the last.
        const end = Date.parse(`${week}T00:00:00Z`) + 7 * DAY - 1;
        if (week === WEEK) for (const w of ["2027-01-04", WEEK]) expect(score(trimActivity(a.filter((x) => x.at <= end), end), w)).toEqual(score(a.filter((x) => x.at <= end), w));
      }
    }
  });
});
