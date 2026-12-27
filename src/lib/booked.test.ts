// WCW-247 (mobile audit 2026-12-26, critical 1): booked time is never offered again, anywhere. Runs in Prague (DST zone).
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { addDays, atLocal, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { nextTogether } from "./countdown";
import { dayMarks } from "./dayMarks";
import { plansDuring, recoveryOf, participantsFor, stillTicked, takenByPlans, weekPlan } from "./plan";
import { bestBetFor, clashes } from "./rescue";
import { gapsTogether } from "./timeline";
import { simulate, withEdit } from "./whatIf";
import type { Answer } from "./domain/whosIn";
import type { AvailabilityEntry, CalEvent, Space, State } from "./store";

const WED = "2026-12-30";
const NOW = atLocal("2026-12-26", "15:30");
const us: Space = { id: "s", name: "Us", kind: "couple", createdAt: 0, owner: "me", members: [{ id: "me", name: "Me" }, { id: "p", name: "Sam" }] };
const own: Space = { id: "own", name: "Personal", kind: "personal", createdAt: 0, owner: "me", members: [{ id: "me", name: "Me" }] };
const crew: Space = { id: "crew", name: "Crew", kind: "friends", createdAt: 0, owner: "x", members: [{ id: "me", name: "Me" }, { id: "x", name: "Robin" }] };
let n = 0;
const free = (memberId: string, day = WED, from = "18:00", to = "00:00", status: "free" | "busy" = "free"): AvailabilityEntry => ({ id: `a${++n}`, spaceId: "s", memberId, status, ...intervalFrom(day, from, to) });
const plan = (title: string, from: string, to: string, more: Partial<CalEvent> = {}, day = WED): CalEvent => ({ id: `e${++n}`, spaceId: "s", title, allDay: false, ...intervalFrom(day, from, to), ...more });
const state = (events: CalEvent[], availability = [free("me"), free("p")]): State =>
  ({ v: 1, profile: { name: "Me", onboarded: true, currency: "CZK" }, spaces: [own, us, crew], events, availability, tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], activeSpaceId: "s" }) as unknown as State;
const offered = (s: State, minHours = 2) => weekPlan(s, us, "2026-12-26", minHours, undefined, NOW).flatMap((d) => d.windows).map((w) => `${isoFromMs(w.start)} ${hhmmFromMs(w.start)}-${hhmmFromMs(w.end)} ${w.kind}`);

describe("booked time is not offered again (WCW-247)", () => {
  it("the audit's own case: dinner 18:00 to 20:00, both going, leaves 20:00 to midnight", () => {
    const both: Record<string, Answer> = { me: "going", p: "going" };
    expect(offered(state([]))).toEqual([`${WED} 18:00-00:00 confirmed`]);
    expect(offered(state([plan("Dinner", "18:00", "20:00", { rsvp: both })]))).toEqual([`${WED} 20:00-00:00 confirmed`]);
  });

  it("counts before anyone answered, and until everyone said they can't", () => {
    expect(offered(state([plan("Dinner", "18:00", "20:00")]))).toEqual([`${WED} 20:00-00:00 confirmed`]);
    expect(offered(state([plan("Dinner", "18:00", "20:00", { rsvp: { p: "no" } })]))).toEqual([`${WED} 20:00-00:00 confirmed`]);
    expect(offered(state([plan("Dinner", "18:00", "20:00", { rsvp: { me: "no", p: "no" } })]))).toEqual([`${WED} 18:00-00:00 confirmed`]);
  });

  it("a plan in the middle leaves the parts that are still long enough", () => {
    expect(offered(state([plan("Cinema", "19:30", "21:30")]))).toEqual([`${WED} 21:30-00:00 confirmed`]);
    expect(offered(state([plan("Cinema", "19:30", "21:30")]), 1).sort()).toEqual([`${WED} 18:00-19:30 confirmed`, `${WED} 21:30-00:00 confirmed`]);
    expect(offered(state([plan("All evening", "17:00", "00:00")]))).toEqual([]);
  });

  it("is taken out of times that still wait for somebody's answer too", () => {
    expect(offered(state([plan("Dinner", "18:00", "20:00")], [free("me")]))).toEqual([`${WED} 20:00-00:00 possible`]);
  });

  it("an all-day plan (a birthday, a trip together) blocks nothing", () => {
    expect(offered(state([{ ...plan("Trip", "00:00", "00:00"), allDay: true }]))).toEqual([`${WED} 18:00-00:00 confirmed`]);
  });

  it("my own plans elsewhere count on my phone: personal ones, and those I said I'm going to", () => {
    expect(offered(state([plan("Gym", "18:00", "19:00", { spaceId: "own" })]))).toEqual([`${WED} 19:00-00:00 confirmed`]);
    expect(offered(state([plan("Football", "18:00", "20:00", { spaceId: "crew", rsvp: { me: "going" } })]))).toEqual([`${WED} 20:00-00:00 confirmed`]);
    expect(offered(state([plan("Football", "18:00", "20:00", { spaceId: "crew" })]))).toEqual([`${WED} 18:00-00:00 confirmed`]);
    expect(offered(state([plan("Football", "18:00", "20:00", { spaceId: "crew", rsvp: { me: "no", x: "going" } })]))).toEqual([`${WED} 18:00-00:00 confirmed`]);
  });

  it("a long night out is not a night shift: no sleep is cut after it", () => {
    const s = state([plan("New Year's Eve", "20:00", "04:00")], [free("me", WED, "18:00", "04:00"), free("p", WED, "18:00", "04:00"), free("me", "2026-12-31", "04:00", "12:00"), free("p", "2026-12-31", "04:00", "12:00")]);
    expect(recoveryOf(participantsFor(s, us))).toEqual([]);
    expect(offered(s).sort()).toEqual([`${WED} 18:00-20:00 confirmed`, "2026-12-31 04:00-12:00 confirmed"]);
  });

  it("Today, the calendar's marks and the timeline say the same", () => {
    const dinner = plan("Dinner", "18:00", "20:00");
    const s = state([dinner]);
    expect(gapsTogether(s, us, WED, 3_600_000, NOW).map((g) => `${hhmmFromMs(g.start)}-${hhmmFromMs(g.end)}`)).toEqual(["20:00-00:00"]);
    expect(nextTogether(s, NOW)).toMatchObject({ kind: "plan", event: { id: dinner.id } });
    expect(dayMarks(s, [WED], NOW).get(WED)).toMatchObject({ plans: 1, together: true });
    expect(dayMarks(state([plan("All evening", "18:00", "00:00")]), [WED], NOW).get(WED)).toMatchObject({ plans: 1, together: false });
  });

  it("a plan that has to move doesn't stand in its own way, but another plan does", () => {
    const cinema = plan("Cinema", "18:00", "20:00", {}, "2026-12-29");
    const s = state([cinema, plan("Dinner", "18:00", "20:00")], [free("me", "2026-12-29", "18:00", "20:00", "busy"), free("p", "2026-12-29"), free("me"), free("p")]);
    expect(clashes(s, NOW).map((c) => c.event.title)).toEqual(["Cinema"]);
    expect(bestBetFor(s, us, cinema, NOW)).toEqual({ start: atLocal(WED, "20:00"), end: atLocal(WED, "22:00") });
    // Off by an hour: the evening it is on already is still free around it.
    const late = plan("Late film", "21:00", "23:00");
    expect(bestBetFor(state([late]), us, late, NOW)).toBeNull();
  });
});

describe("what a new plan would lie over (WCW-247)", () => {
  const over = (s: State, from: string, to: string, except?: string, spaceId = "s") => { const { start, end } = intervalFrom(WED, from, to); return plansDuring(s, spaceId, start, end, except).map((e) => e.title); };
  const s = state([plan("Dinner", "18:00", "20:00", { rsvp: { me: "going", p: "going" } }), plan("Gym", "07:00", "08:00", { spaceId: "own" })]);

  it("names the plan it overlaps, not one that ends when it starts", () => {
    expect(over(s, "19:00", "21:00")).toEqual(["Dinner"]);
    expect(over(s, "20:00", "22:00")).toEqual([]);
    expect(over(s, "16:00", "18:00")).toEqual([]);
  });
  it("names mine in another space too, unless I said I can't", () => {
    expect(over(s, "07:30", "09:00")).toEqual(["Gym"]);
    expect(over(s, "18:30", "19:00", undefined, "own")).toEqual(["Dinner"]);
    expect(over(state([plan("Football", "18:00", "20:00", { spaceId: "crew" })]), "18:00", "20:00")).toEqual(["Football"]);
    expect(over(state([plan("Football", "18:00", "20:00", { spaceId: "crew", rsvp: { me: "no" } })]), "18:00", "20:00")).toEqual([]);
  });
  it("leaves out the plan being changed, and one nobody is coming to", () => {
    const e = s.events[0];
    expect(over(s, "18:00", "21:00", e.id)).toEqual([]);
    expect(over(state([plan("Dinner", "18:00", "20:00", { rsvp: { me: "no", p: "no" } })]), "18:00", "20:00")).toEqual([]);
  });
});

describe("a shift over a booked evening costs that evening (WCW-251)", () => {
  const evening = [free("me", WED, "18:00", "22:00"), free("p", WED, "18:00", "22:00")];
  const lost = (events: CalEvent[]) => simulate(state(events, evening), us, { kind: "extra", ...intervalFrom(WED, "17:00", "23:00") }, 2, NOW).lost.map((w) => `${isoFromMs(w.start)} ${hhmmFromMs(w.start)}-${hhmmFromMs(w.end)}`);

  it("the dinner you both go to is time together too", () => {
    expect(lost([])).toEqual([`${WED} 18:00-22:00`]);
    expect(lost([plan("Dinner", "18:00", "21:30", { rsvp: { me: "going", p: "going" } })])).toEqual([`${WED} 18:00-22:00`]);
    expect(lost([plan("Dinner", "18:00", "20:00")])).toEqual([`${WED} 18:00-22:00`]);
  });
  it("what my own plan elsewhere takes was never time together", () => {
    expect(lost([plan("Gym", "18:00", "19:00", { spaceId: "own" })])).toEqual([`${WED} 19:00-22:00`]);
  });
});

describe("times ticked for a poll (WCW-251)", () => {
  const windows = (s: State, now = NOW) => weekPlan(s, us, "2026-12-26", 2, undefined, now).flatMap((d) => d.windows);
  const SAT = "2026-12-26", today = [free("me", SAT, "15:00", "20:00"), free("p", SAT, "15:00", "20:00")];
  /** What is on offer at that time, and whether each of it is the time that was ticked at three. */
  const at = (time: string, s: State) => {
    const [ticked] = windows(state([], today));
    return windows(s, atLocal(SAT, time)).map((w) => [hhmmFromMs(w.start), stillTicked(s, us, 2, ticked, w)]);
  };

  it("a time a plan was put in is not the one that was ticked", () => {
    const [ticked] = windows(state([]));
    const still = (s: State) => windows(s).some((w) => stillTicked(s, us, 2, ticked, w));
    expect(still(state([]))).toBe(true);
    for (const [from, to] of [["18:00", "20:00"], ["20:00", "22:00"]]) expect(still(state([plan("Dinner", from, to)]))).toBe(false);
  });
  it("one that is running stays ticked while its first quarter hours go by, not when something takes them", () => {
    expect(at("16:10", state([], today))).toEqual([["16:15", true]]);
    expect(at("16:10", state([plan("Walk", "16:00", "17:00", {}, SAT)], today))).toEqual([["17:00", false]]);
  });
  it("nor is what is left of it ticked by itself once that is over: a plan, a to-do or busy hours", () => {
    expect(at("17:05", state([plan("Walk", "15:30", "17:15", {}, SAT)], today))).toEqual([["17:15", false]]);
    expect(at("17:05", state([], [...today, { ...free("p", SAT, "15:30", "17:15"), status: "busy" }]))).toEqual([["17:15", false]]);
  });
  it("a plan in another space that takes nobody's hours leaves it ticked", () => {
    expect(at("17:05", state([plan("Quiz", "15:30", "18:00", { spaceId: "crew" }, SAT)], today))).toEqual([["17:15", true]]);
  });
});

describe("why there is no time together (WCW-251)", () => {
  const evening = [free("me", WED, "18:00", "20:00"), free("p", WED, "18:00", "20:00")];
  const taken = (events: CalEvent[], availability = evening, now = NOW) => takenByPlans(state(events, availability), us, "2026-12-26", 2, now);

  it("it is taken by a plan, or there was none", () => {
    expect(taken([plan("Dinner", "18:00", "20:00")])).toBe(true);
    expect(taken([plan("Dinner", "18:00", "20:00")], [free("me"), free("p", WED, "18:00", "00:00", "busy")])).toBe(false);
  });
  it("a time that has passed isn't the reason", () => {
    expect(taken([plan("Dinner", "18:00", "20:00")], evening, atLocal(WED, "21:00"))).toBe(false);
  });
});

describe("free together for days on end is one time a day (WCW-253)", () => {
  const span = (memberId: string, a: number, b: number): AvailabilityEntry => ({ id: `a${++n}`, spaceId: "s", memberId, status: "free", start: a, end: b });
  const both = (a: number, b: number) => [span("me", a, b), span("p", a, b)];
  const from = (week: string, availability: AvailabilityEntry[], minHours = 2, events: CalEvent[] = [], now = NOW) =>
    weekPlan(state(events, availability), us, week, minHours, undefined, now).flatMap((d) => d.windows.map((w) => `${d.date} ${hhmmFromMs(w.start)}-${hhmmFromMs(w.end)} ${(w.end - w.start) / 3_600_000}`)).sort();

  it("a fortnight off: every day of both weeks has its own", () => {
    const off = both(atLocal("2026-12-26", "00:00"), atLocal("2027-01-09", "00:00"));
    const one = from("2026-12-26", off), two = from("2027-01-02", off);
    expect(one).toEqual(["2026-12-26 15:30-06:00 14.5", ...["27", "28", "29", "30", "31"].map((d) => `2026-12-${d} 06:00-06:00 24`), "2027-01-01 06:00-06:00 24"]);
    expect(two).toHaveLength(7);
    expect(two.at(-1)).toBe("2027-01-08 06:00-00:00 18");
    // seen from any day in it, a day has the same hours: a tick in one week is the same time in the next
    expect(from("2026-12-30", off).filter((x) => x.startsWith("2027-01-0"))).toEqual([one.at(-1), ...two.slice(0, 4)]);
    const days = Array.from({ length: 21 }, (_, i) => addDays("2026-12-26", i));
    expect([...dayMarks(state([], off), days, NOW)].filter(([, m]) => m.together).map(([d]) => d)).toEqual(days.slice(0, 14));
  });

  it("a weekend from Friday evening: Friday with its night, Saturday, Sunday", () => {
    const weekend = both(atLocal("2027-01-01", "18:00"), atLocal("2027-01-04", "06:00"));
    expect(from("2026-12-26", weekend)).toEqual(["2027-01-01 18:00-06:00 12"]);
    expect(from("2027-01-02", weekend)).toEqual(["2027-01-02 06:00-06:00 24", "2027-01-03 06:00-06:00 24"]);
  });

  it("an evening and the morning after it stay one, to noon", () => {
    expect(from("2026-12-26", both(atLocal(WED, "22:00"), atLocal("2026-12-31", "10:00")))).toEqual([`${WED} 22:00-10:00 12`]);
    expect(from("2026-12-26", both(atLocal(WED, "22:00"), atLocal("2026-12-31", "12:00")))).toEqual([`${WED} 22:00-12:00 14`]);
    expect(from("2026-12-26", both(atLocal(WED, "22:00"), atLocal("2026-12-31", "13:00")))).toEqual([`${WED} 22:00-06:00 8`, "2026-12-31 06:00-13:00 7"]);
  });

  it("no part is shorter than the length asked for, and a plan still takes its hours out", () => {
    const early = both(atLocal(WED, "04:30"), atLocal("2026-12-31", "20:00"));
    expect(from("2026-12-26", early)).toEqual([`${WED} 06:00-06:00 24`, "2026-12-31 06:00-20:00 14"]);
    expect(from("2026-12-26", early, 1)).toEqual([`${WED} 04:30-06:00 1.5`, `${WED} 06:00-06:00 24`, "2026-12-31 06:00-20:00 14"]);
    expect(from("2026-12-26", early, 2, [plan("Lunch", "12:00", "14:00")])).toEqual([`${WED} 04:30-12:00 7.5`, `${WED} 14:00-06:00 16`, "2026-12-31 06:00-20:00 14"]);
  });

  it("one of a day or less stays whole, whenever it starts", () => {
    for (const [a, b, h] of [["04:00", "14:00", 10], ["03:00", "02:00", 23], ["06:00", "06:00", 24], ["09:00", "09:00", 24]] as const) {
      expect(from("2026-12-26", both(atLocal(WED, a), atLocal(b <= a ? "2026-12-31" : WED, b)))).toEqual([`${WED} ${a}-${b} ${h}`]);
    }
  });

  it("a day doesn't move to other hours while it runs: a tick on tomorrow stays", () => {
    const at = (h: string, d = "2026-12-26") => atLocal(d, h);
    const morning = both(at("08:00"), at("11:00", "2026-12-27")), noon = both(at("18:00"), at("14:00", "2026-12-27"));
    for (const [off, now, want] of [
      [morning, at("10:40"), ["2026-12-26 10:45-06:00 19.25", "2026-12-27 06:00-11:00 5"]],
      [morning, at("10:50"), ["2026-12-26 11:00-06:00 19", "2026-12-27 06:00-11:00 5"]],
      [noon, at("23:40"), ["2026-12-26 23:45-06:00 6.25", "2026-12-27 06:00-14:00 8"]],
    ] as const) expect(from("2026-12-26", [...off], 2, [], now)).toEqual(want);
    expect(from("2026-12-27", noon, 2, [], at("00:05", "2026-12-27"))).toEqual(["2026-12-27 00:15-06:00 5.75", "2026-12-27 06:00-14:00 8"]);
  });

  it("a day that has grown since it was ticked still holds the ticked hours; one that lost some doesn't", () => {
    const off = both(atLocal("2026-12-28", "12:00"), atLocal("2027-01-05", "00:00"));
    const on = (events: CalEvent[]) => { const s = state(events, off); return { s, all: weekPlan(s, us, "2026-12-26", 2, undefined, NOW).flatMap((d) => d.windows) }; };
    const [monday, tuesday, wednesday] = on([]).all;
    const { s, all } = on([{ ...plan("Lunch", "10:00", "12:00"), start: atLocal("2026-12-29", "10:00"), end: atLocal("2026-12-29", "12:00") }]);
    expect(all.filter((w) => stillTicked(s, us, 2, monday, w)).map((w) => hhmmFromMs(w.end))).toEqual(["10:00"]);
    expect(all.filter((w) => stillTicked(s, us, 2, tuesday, w))).toEqual([]);
    expect(all.filter((w) => stillTicked(s, us, 2, wednesday, w))).toHaveLength(1);
  });

  it("days one of them hasn't said anything about are asked about, days both said free aren't", () => {
    const mine = span("me", atLocal("2026-12-27", "00:00"), atLocal("2026-12-29", "06:00")), theirs = span("p", atLocal("2026-12-27", "00:00"), atLocal("2027-01-02", "00:00"));
    const s = state([], [mine, theirs]);
    const read = (kind: string) => weekPlan(s, us, "2026-12-26", 2, undefined, NOW).flatMap((d) => d.windows.filter((w) => w.kind === kind).map((w) => `${d.date.slice(8)} ${w.unknownParticipants.join()}`));
    expect(read("confirmed")).toEqual(["27 ", "27 ", "28 "]);
    expect(read("possible")).toEqual(["29 me", "30 me", "31 me", "01 me"]);
  });

  it.each([1, 2, 4])("What if counts hours, not days: an evening shift costs the evening and gives nothing, a swap back the other way round (at least %i h)", (min) => {
    const said = (r: ReturnType<typeof simulate>) => [r.lost, r.gained].map((x) => x.map((w) => `${hhmmFromMs(w.start)}-${hhmmFromMs(w.end)}`).join());
    const change = { start: atLocal(WED, "17:00"), end: atLocal(WED, "23:00") };
    for (const off of [both(atLocal("2026-12-29", "19:00"), atLocal("2026-12-31", "07:00")), both(atLocal("2026-12-26", "00:00"), atLocal("2027-01-09", "00:00"))]) {
      const now = state([], off), shift = simulate(now, us, { kind: "extra", ...change }, min, NOW);
      expect(said(shift)).toEqual(["17:00-23:00", ""]);
      expect(said(simulate(withEdit(now, shift.edit), us, { kind: "off", ...change }, min, NOW))).toEqual(["", "17:00-23:00"]);
    }
  });

  it.each([1, 2, 4])("the days the clocks change are 23 and 25 hours, no hour is lost or doubled (at least %i h)", (min) => {
    const at = atLocal("2027-03-26", "12:00"), autumn = atLocal("2027-10-29", "12:00");
    expect(from("2027-03-26", both(atLocal("2027-03-26", "18:00"), atLocal("2027-03-29", "11:00")), min, [], at)).toEqual(["2027-03-26 18:00-06:00 12", "2027-03-27 06:00-06:00 23", "2027-03-28 06:00-06:00 24", "2027-03-29 06:00-11:00 5"]);
    expect(from("2027-10-29", both(atLocal("2027-10-29", "18:00"), atLocal("2027-11-01", "11:00")), min, [], autumn)).toEqual(["2027-10-29 18:00-06:00 12", "2027-10-30 06:00-06:00 25", "2027-10-31 06:00-06:00 24", "2027-11-01 06:00-11:00 5"]);
  });
});
