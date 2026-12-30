// Roadmap 2026-12-20 Batch B1: sleep after a night shift is never the best time together. Prague (DST zone).
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { atLocal, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { goldenStart, hourScore, isNightShift, minus, recoveryAfter } from "./domain/recovery";
import { localHour, weekPlan } from "./plan";
import { nextTogether } from "./countdown";
import { gapsTogether } from "./timeline";
import type { AvailabilityEntry, Space, State } from "./store";

let n = 0;
const entry = (memberId: string, day: string, from: string, to: string, status: "free" | "busy"): AvailabilityEntry => ({ id: `b${++n}`, spaceId: "s", memberId, status, ...intervalFrom(day, from, to) });
const at = (ms: number) => `${isoFromMs(ms)} ${hhmmFromMs(ms)}`;
const space: Space = { id: "s", name: "Us", kind: "couple", createdAt: 0, owner: "me", members: [{ id: "me", name: "Me" }, { id: "p", name: "Sam" }] };
const state = (availability: AvailabilityEntry[]): State =>
  ({ v: 1, profile: { name: "Me", onboarded: true, currency: "EUR" }, spaces: [space], events: [], availability, tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], asks: [], activeSpaceId: null }) as State;

describe("recovery after a night shift", () => {
  it("knows a night shift from a long day", () => {
    expect(isNightShift({ status: "busy", ...intervalFrom("2026-12-21", "19:00", "07:00") }, localHour)).toBe(true);
    expect(isNightShift({ status: "busy", ...intervalFrom("2026-12-21", "07:00", "19:00") }, localHour)).toBe(false);
    expect(isNightShift({ status: "free", ...intervalFrom("2026-12-21", "19:00", "07:00") }, localHour)).toBe(false);
  });
  it("a busy stretch longer than a shift (a day and a night away) leaves no sleep behind (fix batch 2026-12-20)", () => {
    const start = atLocal("2026-12-21", "18:00");
    expect(isNightShift({ status: "busy", start, end: start + 24 * 3_600_000 }, localHour)).toBe(false);
    expect(isNightShift({ status: "busy", start, end: start + 16 * 3_600_000 }, localHour)).toBe(true);
  });
  it("the sleep marked busy after a shift is no shift of its own, whenever the shift ends (WCW-260)", () => {
    for (const end of ["02:30", "03:00", "03:30", "03:59", "04:00", "06:00"]) {
      const shift = { status: "busy" as const, ...intervalFrom("2026-12-21", "18:00", end) }, sleep = { status: "busy" as const, start: shift.end, end: shift.end + 7 * 3_600_000 };
      expect([end, ...recoveryAfter([shift, sleep], localHour)]).toEqual([end, { start: sleep.start, end: sleep.end }]);
    }
    // Two shifts back to back are two.
    const one = { status: "busy" as const, ...intervalFrom("2026-12-21", "18:00", "03:00") }, two = { status: "busy" as const, start: one.end, end: one.end + 8 * 3_600_000 };
    expect(recoveryAfter([one, two], localHour)).toHaveLength(2);
  });

  it("sleep runs seven hours from the end of the shift", () => {
    const r = recoveryAfter([{ status: "busy", ...intervalFrom("2026-12-21", "22:00", "06:00") }], localHour);
    expect(r.map((x) => `${at(x.start)}–${at(x.end)}`)).toEqual(["2026-12-22 06:00–2026-12-22 13:00"]);
  });
  it("cuts a window around blocked stretches", () => {
    expect(minus({ start: 0, end: 10 }, [{ start: 3, end: 5 }])).toEqual([{ start: 0, end: 3 }, { start: 5, end: 10 }]);
    expect(minus({ start: 0, end: 10 }, [{ start: -1, end: 11 }])).toEqual([]);
  });

  it("the morning after a night shift is never the next time together", () => {
    const now = atLocal("2026-12-21", "12:00");
    // Sam: night 21→22, then marked free all of the 22nd; I'm free all of the 22nd too.
    const list = [entry("p", "2026-12-21", "19:00", "07:00", "busy"), entry("p", "2026-12-22", "07:00", "23:00", "free"), entry("me", "2026-12-22", "07:00", "23:00", "free")];
    const t = nextTogether(state(list), now)!;
    expect(at(t.start)).toBe("2026-12-22 14:00");
    const day = weekPlan(state(list), space, "2026-12-21", 1, undefined, now).find((d) => d.date === "2026-12-22")!;
    expect(at(day.confirmed!.start)).toBe("2026-12-22 14:00");
  });

  it("every screen offers the same hours after a night, and one time once (WCW-252)", () => {
    const now = atLocal("2026-12-21", "12:00");
    const night = entry("p", "2026-12-21", "19:00", "07:00", "busy");
    const free = [entry("p", "2026-12-22", "08:00", "22:00", "free"), entry("me", "2026-12-22", "08:00", "22:00", "free")];
    const span = (g: { start: number; end: number }) => `${hhmmFromMs(g.start)}-${hhmmFromMs(g.end)}`;
    const s = state([night, ...free]);
    // Day by day and the strip on Today said 8:00-22:00 beside a list that said 14:00-22:00.
    expect(gapsTogether(s, space, "2026-12-22", 3_600_000, now).map(span)).toEqual(["14:00-22:00"]);
    // Marked from 6:00, my hours before Sam's made a second, "possible" 14:00-22:00.
    const early = state([night, free[0], entry("me", "2026-12-22", "06:00", "22:00", "free")]);
    expect(weekPlan(early, space, "2026-12-21", 1, undefined, now).flatMap((d) => d.windows).map((w) => `${w.kind} ${span(w)}`)).toEqual(["confirmed 14:00-22:00"]);
  });

});

describe("golden hours (Pro)", () => {
  it("evenings score highest, quiet hours zero, just after sleep lower", () => {
    const eve = atLocal("2026-12-22", "19:00");
    expect(hourScore(eve, localHour, [])).toBe(90);
    expect(hourScore(atLocal("2026-12-22", "23:30"), localHour, [])).toBe(0);
    expect(hourScore(atLocal("2026-12-22", "14:00"), localHour, [{ start: atLocal("2026-12-22", "06:00"), end: atLocal("2026-12-22", "13:00") }])).toBe(30);
  });
  it("names the best start inside a long free afternoon and evening", () => {
    const w = { start: atLocal("2026-12-22", "14:00"), end: atLocal("2026-12-22", "23:00") };
    const g = goldenStart(w, 2 * 3_600_000, localHour, []);
    expect(at(g.at)).toBe("2026-12-22 18:00");
  });
});

describe("what-if simulator (B2, Pro)", () => {
  const now = atLocal("2026-12-21", "08:00");
  const base = () => [entry("me", "2026-12-23", "17:00", "23:00", "free"), entry("p", "2026-12-23", "17:00", "23:00", "free"), entry("p", "2026-12-24", "17:00", "23:00", "free"), entry("me", "2026-12-24", "07:00", "19:00", "busy")];
  const span = (x: { start: number; end: number }) => `${at(x.start)}–${hhmmFromMs(x.end)}`;

  it("an extra shift shows the evening together it would cost, and saves nothing", async () => {
    const { simulate } = await import("./whatIf");
    const s = state(base());
    const before = JSON.stringify(s);
    const r = simulate(s, space, { kind: "extra", ...intervalFrom("2026-12-23", "15:00", "21:00") }, 1, now);
    expect(r.lost.map(span)).toEqual(["2026-12-23 17:00–21:00"]);
    expect(r.gained).toEqual([]);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("swapping a shift off shows the time together it would win", async () => {
    const { simulate } = await import("./whatIf");
    const r = simulate(state(base()), space, { kind: "off", ...intervalFrom("2026-12-24", "17:00", "23:00") }, 1, now);
    expect(r.gained.map(span)).toEqual(["2026-12-24 17:00–23:00"]);
    expect(r.lost).toEqual([]);
  });

  it("the edit trims my overlapping entry instead of stacking a second one on it", async () => {
    const { whatIfEdit } = await import("./whatIf");
    const s = state(base());
    const e = whatIfEdit(s, "s", { kind: "off", ...intervalFrom("2026-12-24", "17:00", "23:00") });
    expect(e.removeIds).toEqual([s.availability[3].id]);
    expect(e.add.map((a) => `${a.status} ${span(a)}`)).toEqual(["busy 2026-12-24 07:00–17:00", "free 2026-12-24 17:00–23:00"]);
  });
});
