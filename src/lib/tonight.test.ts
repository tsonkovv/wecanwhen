import { describe, expect, it } from "vitest";
import { atLocal, todayISO, addDays } from "./dates";
import { emptyState, ME, type CalEvent, type State } from "./store";
import { eveningOf, tonight } from "./tonight";

const day = todayISO();
function state(): State {
  const s = emptyState();
  s.spaces.push({ id: "c", name: "Home", kind: "couple", createdAt: 1, owner: ME, members: [{ id: ME, name: "Me" }, { id: "a", name: "Ana" }] });
  s.spaces.push({ id: "f", name: "Crew", kind: "friends", createdAt: 2, owner: ME, members: [{ id: ME, name: "Me" }, { id: "a2", name: "Ana" }, { id: "b", name: "Ben" }, { id: "k", name: "Kai" }] });
  return s;
}

describe("who's free tonight", () => {
  it("rolls to tomorrow evening late at night", () => {
    expect(eveningOf(atLocal(day, "12:00")).tomorrow).toBe(false);
    const late = eveningOf(atLocal(day, "22:30"));
    expect(late.tomorrow).toBe(true);
    expect(late.day).toBe(addDays(day, 1));
  });
  it("counts marked evenings only, busy wins, each person once", () => {
    const s = state();
    const at = (h: string) => atLocal(day, h);
    s.availability.push({ id: "1", spaceId: "c", memberId: "a", start: at("17:00"), end: at("23:30"), status: "free" });
    s.availability.push({ id: "2", spaceId: "f", memberId: "b", start: at("18:00"), end: at("23:00"), status: "free" });
    s.availability.push({ id: "3", spaceId: "f", memberId: "b", start: at("20:00"), end: at("21:00"), status: "busy" });
    const t = tonight(s, at("12:00"));
    expect(t.people.map((p) => [p.name, p.status])).toEqual([["Ana", "free"], ["Kai", "unknown"], ["Ben", "busy"]]);
    expect(t.spaceId).toBe("c");
  });
  it("an evening that is planned with somebody is taken, however it was marked (WCW-251)", () => {
    const s = state();
    const at = (h: string) => atLocal(day, h);
    const plan = (id: string, spaceId: string, from: string, to: string, more: Partial<CalEvent> = {}): CalEvent => ({ id, spaceId, title: id, start: at(from), end: at(to), allDay: false, ...more }) as CalEvent;
    const seen = (events: CalEvent[], h = "12:00") => tonight({ ...s, events }, at(h)).people.map((p) => [p.name, p.status, p.plan?.id]);
    for (const [id, spaceId, memberId] of [["1", "c", "a"], ["2", "f", "b"]]) s.availability.push({ id, spaceId, memberId, start: at("18:00"), end: at("23:00"), status: "free" });

    expect(seen([])).toEqual([["Ana", "free", undefined], ["Ben", "free", undefined], ["Kai", "unknown", undefined]]);
    expect(seen([plan("Dinner", "c", "18:00", "23:00")])).toEqual([["Ana", "busy", "Dinner"], ["Ben", "free", undefined], ["Kai", "unknown", undefined]]);
    expect(tonight({ ...s, events: [plan("Dinner", "c", "18:00", "23:00")] }, at("12:00")).spaceId).toBe("f");
    // Ana is in both spaces, once on the card.
    expect(seen([plan("Quiz", "f", "19:00", "21:00", { rsvp: { k: "no" } })])).toEqual([["Ana", "busy", "Quiz"], ["Ben", "busy", "Quiz"], ["Kai", "unknown", undefined]]);
    // I'm not coming: it isn't with me, but Ben isn't free.
    expect(seen([plan("Quiz", "f", "19:00", "21:00", { rsvp: { me: "no", k: "no", a2: "no" } })])).toEqual([["Ana", "free", undefined], ["Kai", "unknown", undefined], ["Ben", "busy", undefined]]);
    // A birthday takes no hours, lunch isn't tonight, and a dinner that is over leaves the rest of the evening.
    expect(seen([plan("Birthday", "c", "00:00", "23:59", { allDay: true }), plan("Lunch", "c", "12:00", "14:00")])[0]).toEqual(["Ana", "free", undefined]);
    expect(seen([plan("Dinner", "c", "18:00", "19:30")], "20:00")[0]).toEqual(["Ana", "free", undefined]);
  });
  it("is empty without a shared space", () => {
    expect(tonight(emptyState()).people).toEqual([]);
  });
});
