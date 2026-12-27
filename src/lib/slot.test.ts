import { describe, expect, it } from "vitest";
import { hoursFor } from "./domain/costsTogether";
import { addDays, atLocal, hhmmFromMs, isoFromMs, todayISO } from "./dates";
import { planIn, slotIn, slotsToAsk } from "./plan";
import { actions, emptyState, getState, type CalEvent, type State } from "./store";

// Hours offered inside a longer free time (WCW-252): one rule for every "Plan" and every poll.
const day = addDays(todayISO(), 3);
const at = (h: string, d = day) => atLocal(d, h);
const w = (from: string, to: string, d = day) => ({ start: at(from, d), end: to < from ? at(to, addDays(d, 1)) : at(to, d) });
const event = (spaceId: string, from: string, to: string, n: number): CalEvent => ({ id: `${spaceId}${n}`, spaceId, title: "Dinner", ...w(from, to, addDays(day, -20 + n)), allDay: false });
const state = (events: CalEvent[] = []): State => ({ ...emptyState(), events });
const said = (x: { start: number; end: number }) => `${isoFromMs(x.start) === day ? "" : "next day "}${hhmmFromMs(x.start)}-${hhmmFromMs(x.end)}`;
const slot = (x: { start: number; end: number }, opt?: { atLeast?: number; exactly?: number }, s = state()) => said(slotIn(s, "c", x, opt));
const H = 3_600_000;

describe("the hours offered inside a free time", () => {
  it("is the evening of a free day, not its morning", () => {
    expect(slot(w("08:00", "22:00"))).toBe("18:00-20:00");
    expect(slot(w("17:00", "22:00"))).toBe("18:00-20:00");
  });
  it("is when this space usually meets, and no other space", () => {
    const s = state([event("c", "19:30", "22:00", 1), event("c", "19:30", "22:00", 2), event("f", "09:00", "10:00", 1), event("f", "09:00", "10:00", 2), event("f", "09:00", "10:00", 3)]);
    expect(slot(w("08:00", "23:00"), {}, s)).toBe("19:30-22:00");
    // It doesn't fit: the evening, then the start of what there is.
    expect(slot(w("08:00", "21:00"), {}, s)).toBe("18:00-20:00");
    expect(slot(w("08:00", "12:00"), {}, s)).toBe("08:00-10:00");
  });
  it("starts at the start of a free time without that evening, and never runs over it", () => {
    expect(slot(w("08:00", "14:00"))).toBe("08:00-10:00");
    expect(slot(w("19:00", "20:00"))).toBe("19:00-20:00");
    expect(slot(w("19:15", "23:00"))).toBe("19:15-21:15");
  });
  it("keeps the length looked for: it runs on, and where the time ends first it begins earlier", () => {
    expect(slot(w("08:00", "23:00"), { atLeast: 4 * H })).toBe("18:00-22:00");
    expect(slot(w("08:00", "21:00"), { atLeast: 4 * H })).toBe("17:00-21:00");
    expect(slot(w("17:30", "21:00"), { atLeast: 3 * H })).toBe("18:00-21:00");
    expect(slot(w("08:00", "22:00"), { atLeast: H })).toBe("18:00-20:00");
    expect(slot(w("08:00", "22:00"), { exactly: H })).toBe("18:00-19:00");
    expect(slot(w("08:00", "22:00"), { exactly: 6 * H })).toBe("16:00-22:00");
  });
  // Every card names the day its free time begins on: a plan from it is for that day (WCW-254).
  it("stays on the day a free time over several days begins", () => {
    expect(slot(w("21:00", "20:30"))).toBe("21:00-23:00");
    expect(slot({ start: at("19:15"), end: at("22:00", addDays(day, 1)) })).toBe("19:15-21:15");
    expect(slot({ start: at("09:00"), end: at("22:00", addDays(day, 2)) })).toBe("18:00-20:00");
  });
  it("looks for the usual hours on that day only", () => {
    const s = state([event("c", "10:00", "12:00", 1), event("c", "10:00", "12:00", 2)]);
    expect(slot(w("18:00", "12:00"), {}, s)).toBe("18:00-20:00");
    expect(slot(w("08:00", "22:00"), {}, s)).toBe("10:00-12:00");
  });
  it("gives New plan its day and hours", () => expect(planIn(state(), "c", w("08:00", "22:00"))).toEqual({ date: day, spaceId: "c", from: "18:00", to: "20:00", fromOverlap: true }));
  it("keeps an idea in its part of the day", () => {
    expect(slot(hoursFor("morning", w("06:00", "22:00")), { exactly: H })).toBe("07:00-08:00");
    expect(slot(hoursFor("evening", w("08:00", "22:00")), { exactly: 3 * H })).toBe("18:00-21:00");
    expect(slot(hoursFor("any", w("08:00", "22:00")), { exactly: 2 * H })).toBe("18:00-20:00");
  });
});

describe("a poll from Find time", () => {
  // Free 8:00 to 22:00 for you, 18:00 to 22:00 for both: two cards, and both hold 18:00 to 20:00.
  const ask = (ticked: { start: number; end: number }[], atLeast = 2 * H) => slotsToAsk(ticked, atLeast, (x) => slotIn(state(), "c", x, { atLeast }), (x) => slotIn(state(), "c", x, { atLeast })).map(said);
  it("asks about two times when an evening and the day around it are ticked", () => {
    expect(ask([w("18:00", "22:00"), w("08:00", "22:00")])).toEqual(["18:00-20:00", "08:00-10:00"]);
    expect(ask([w("08:00", "22:00"), w("18:00", "22:00")])).toEqual(["08:00-10:00", "18:00-20:00"]);
    // The time before is too short for the hours looked for: the time after it.
    expect(ask([w("18:00", "21:00"), w("17:00", "23:30")])).toEqual(["18:00-20:00", "21:00-23:00"]);
  });
  it("looks between two of them as well, and never at the night", () => {
    expect(ask([w("08:00", "12:00"), w("18:00", "22:00"), w("08:00", "22:00")])).toEqual(["08:00-10:00", "18:00-20:00", "12:00-14:00"]);
    expect(ask([w("18:00", "22:00"), { start: at("00:00"), end: at("00:00", addDays(day, 1)) }])).toEqual(["18:00-20:00", "08:00-10:00"]);
    for (const until of ["23:30", "00:00"]) expect(ask([w("18:00", until), w("18:00", "06:00")])).toEqual(["18:00-20:00"]);
  });
  it("asks about the same hours once when the wider time has no others", () => {
    expect(ask([w("18:00", "22:00"), w("17:00", "23:00")])).toEqual(["18:00-20:00"]);
    expect(ask([w("18:00", "22:00"), w("08:00", "22:00", addDays(day, 1))])).toEqual(["18:00-20:00", "next day 18:00-20:00"]);
  });
  const close = (question: string) => {
    const spaceId = actions.createSpace("Home", "couple", ["Sam"]);
    const id = actions.addPoll(spaceId, question, [{ label: "Fri", ...w("18:00", "20:00") }, { label: "Sat", ...w("18:00", "20:00", addDays(day, 1)) }]);
    actions.confirmPoll(id, getState().polls.find((p) => p.id === id)!.options[0].id);
    return getState().events.find((e) => e.fromPollId === id)!.title;
  };
  it("gives the plan the name that was asked for, and never the old standard question", () => {
    expect(close("Dinner?")).toBe("Dinner");
    expect(close("When works for everyone?")).toBe("Time together");
  });
});
