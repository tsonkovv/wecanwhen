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
  it("counts marked evenings only, each person once; an hour that is taken leaves the rest of the evening (WCW-252)", () => {
    const s = state();
    const at = (h: string) => atLocal(day, h);
    s.availability.push({ id: "1", spaceId: "c", memberId: "a", start: at("17:00"), end: at("23:30"), status: "free" });
    s.availability.push({ id: "2", spaceId: "f", memberId: "b", start: at("18:00"), end: at("23:00"), status: "free" });
    s.availability.push({ id: "3", spaceId: "f", memberId: "b", start: at("20:00"), end: at("21:00"), status: "busy" });
    const t = tonight(s, at("12:00"));
    expect(t.people.map((p) => [p.name, p.status])).toEqual([["Ana", "free"], ["Ben", "free"], ["Kai", "unknown"]]);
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
    // I'm not coming: it isn't with me, but it leaves Ben no hour of his evening. A shorter one does (WCW-252).
    const without = { rsvp: { me: "no", k: "no", a2: "no" } } as const;
    expect(seen([plan("Quiz", "f", "18:30", "22:30", without)])).toEqual([["Ana", "free", undefined], ["Kai", "unknown", undefined], ["Ben", "busy", undefined]]);
    expect(seen([plan("Quiz", "f", "19:00", "21:00", without)])[1]).toEqual(["Ben", "free", undefined]);
    // A birthday takes no hours, lunch isn't tonight, and a dinner that is over leaves the rest of the evening.
    expect(seen([plan("Birthday", "c", "00:00", "23:59", { allDay: true }), plan("Lunch", "c", "12:00", "14:00")])[0]).toEqual(["Ana", "free", undefined]);
    expect(seen([plan("Dinner", "c", "18:00", "19:30")], "20:00")[0]).toEqual(["Ana", "free", undefined]);
  });
  it("calls somebody free only with a free hour of it left (WCW-252)", () => {
    const s = state();
    const at = (h: string) => atLocal(day, h);
    const mark = (memberId: string, from: number, to: number, status: "free" | "busy") => s.availability.push({ id: `${memberId}${from}`, spaceId: "f", memberId, start: from, end: to, status });
    const now = (h: string) => tonight({ ...s, spaces: [s.spaces[1]] }, at(h)).people.map((p) => `${p.name} ${p.status}`).sort();
    mark("a2", at("17:00"), at("18:30"), "free"); // half an hour of the evening
    mark("b", at("18:00"), at("20:00"), "free");
    mark("k", at("17:00"), atLocal(addDays(day, 1), "02:00"), "free");
    expect(now("12:00")).toEqual(["Ana unknown", "Ben free", "Kai free"]);
    // An hour later than his free hours began there is no hour of them left.
    expect(now("19:15")).toEqual(["Ana unknown", "Ben unknown", "Kai free"]);
    // A shift until 19:00 leaves the rest of the evening, also seen from the morning before it.
    mark("a2", at("18:30"), at("23:00"), "free");
    mark("a2", at("07:00"), at("19:00"), "busy");
    expect(now("06:00")[0]).toBe("Ana free");
    // One until ten leaves half an hour of what he marked.
    mark("b", at("20:00"), at("22:30"), "free");
    mark("b", at("10:00"), at("22:00"), "busy");
    expect(now("06:00")[1]).toBe("Ben busy");
  });
  it("everyone is free only with an hour that all of us have, me too (WCW-252)", () => {
    const at = (h: string) => atLocal(day, h);
    const seen = (...marks: [string, string, string, "free" | "busy"][]) => {
      const s = state();
      s.spaces.pop();
      marks.forEach(([memberId, from, to, status], i) => s.availability.push({ id: `${i}`, spaceId: "c", memberId, start: at(from), end: at(to), status }));
      const t = tonight(s, at("10:00"));
      return [t.people[0].status, t.mine, t.everyone, t.window && [t.window.start, t.window.end]];
    };
    const ana = ["a", "18:00", "22:00", "free"] as [string, string, string, "free"];
    expect(seen(ana)).toEqual(["free", "unknown", false, undefined]); // mine isn't marked
    expect(seen(ana, [ME, "14:00", "23:00", "busy"])).toEqual(["free", "busy", false, undefined]); // a late shift
    expect(seen(ana, [ME, "14:00", "23:00", "busy"], [ME, "09:00", "23:00", "free"])).toEqual(["free", "busy", false, undefined]);
    expect(seen([ME, "18:00", "22:00", "free"])).toEqual(["unknown", "free", false, undefined]);
    expect(seen(["a", "18:00", "20:00", "free"], [ME, "20:00", "22:00", "free"])).toEqual(["free", "free", false, undefined]); // not at the same hour
    expect(seen(ana, [ME, "19:00", "23:00", "free"])).toEqual(["free", "free", true, [at("19:00"), at("22:00")]]);
  });
  it("a plan with somebody settles the evening with them, also with hours left of it (WCW-251)", () => {
    const s = state();
    for (const memberId of [ME, "a"]) s.availability.push({ id: memberId, spaceId: "c", memberId, start: atLocal(day, "18:00"), end: atLocal(day, "23:00"), status: "free" });
    s.events.push({ id: "e", spaceId: "c", title: "Dinner", start: atLocal(day, "18:00"), end: atLocal(day, "20:00"), allDay: false });
    expect(tonight(s, atLocal(day, "10:00"))).toMatchObject({ everyone: false, window: undefined });
  });
  it("two of us are free, the others of another space aren’t: a time for us, not \"everyone\" (WCW-252)", () => {
    const s = state();
    for (const memberId of [ME, "a"]) s.availability.push({ id: memberId, spaceId: "c", memberId, start: atLocal(day, "18:00"), end: atLocal(day, "22:00"), status: "free" });
    expect(tonight(s, atLocal(day, "10:00"))).toMatchObject({ spaceId: "c", everyone: false, mine: "free", window: { start: atLocal(day, "18:00") } });
  });
  it("is empty without a shared space", () => {
    expect(tonight(emptyState()).people).toEqual([]);
  });
});
