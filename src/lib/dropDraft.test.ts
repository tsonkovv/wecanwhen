import { beforeEach, describe, expect, it } from "vitest";
import { atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { readDrop } from "./domain/drop";
import { draftOf, keepPicks, linkTimes, missingIn, saveDraft, type DropPicks } from "./dropDraft";
import { emptyState, getState, replaceState, type AvailabilityEntry, type Space, type State } from "./store";

const HOME = "home", NOW = atLocal("2026-12-30", "10:00"); // a Wednesday
const home: Space = { id: HOME, name: "Home", kind: "couple", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: "tom", name: "Tom", account: true }] };
const own: Space = { id: "own", name: "Personal", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] };
const alone: Space = { ...home, id: "alone", members: [{ id: "me", name: "Alex" }, { id: "eva", name: "Eva" }] };
let n = 0;
const free = (memberId: string, day: string, from: string, to: string): AvailabilityEntry => ({ id: `a${n++}`, spaceId: HOME, memberId, start: atLocal(day, from), end: atLocal(day, to), status: "free" });
const state = (more: Partial<State> = {}): State => ({ ...emptyState(), spaces: [own, home], ...more });
const draft = (line: string, picks: DropPicks = {}, s: State = getState(), more: { day?: string; spaceId?: string; canDetail?: boolean } = {}) =>
  draftOf(s, readDrop(line, { today: "2026-12-30", now: "10:00", lang: "en", people: [{ id: "tom", name: "Tom" }] }), picks, { now: NOW, canJoin: true, spaceId: HOME, ...more });
const at = (x: { start?: number; end?: number }) => (x.start && x.end ? `${isoFromMs(x.start)} ${hhmmFromMs(x.start)}-${hhmmFromMs(x.end)}` : "none");

beforeEach(() => replaceState(state()));

describe("the card for a typed line (WCW-259)", () => {
  it("a plan goes where you share time that day", () => {
    const d = draft("pizza Fri?", {}, state({ availability: [free("me", "2027-01-01", "17:00", "23:00"), free("tom", "2027-01-01", "18:30", "22:00")] }));
    expect([d.kind, d.title, at(d)]).toEqual(["event", "Pizza", "2027-01-01 19:00-21:00"]);
    expect(d.slot?.kind).toBe("confirmed");
    expect(d.askable).toEqual(["tom"]);
  });

  it("another day, one tap: the hours are looked for there", () => {
    const s = state({ availability: [free("me", "2027-01-02", "10:00", "16:00"), free("tom", "2027-01-02", "10:00", "16:00")] });
    const d = draft("lunch Fri", { date: "2027-01-02" }, s);
    expect([at(d), d.slot?.kind]).toEqual(["2027-01-02 12:30-13:30", "confirmed"]);
  });

  it("a picked time stays, whatever the line says", () => {
    expect(at(draft("pizza Fri 7pm", { date: "2027-01-02", from: "20:00", to: "22:00" }))).toBe("2027-01-02 20:00-22:00");
  });

  it("another type keeps what was read: name and day", () => {
    const d = draft("pizza Fri?", { kind: "task" });
    expect([d.kind, d.title, d.date, d.start]).toEqual(["task", "Pizza", "2027-01-01", undefined]);
    expect(draft("pizza Fri?", { kind: "shopping" }).items).toEqual(["Pizza"]);
  });

  it("a task keeps its hour: as its time where the space has details, else in its name", () => {
    expect(draft("call the vet Fri 3pm", {}, getState(), { canDetail: true })).toMatchObject({ kind: "task", title: "Call the vet", time: "15:00" });
    expect(draft("call the vet Fri 3pm").title).toMatch(/^Call the vet, 3:00\sPM$|^Call the vet, 15:00$/);
  });

  it("a day can be taken off a task, not off a plan", () => {
    expect(draft("bins Sun", { date: null }).date).toBeUndefined();
    expect(draft("pizza Fri", { date: null }).date).toBe("2027-01-01");
  });

  it("the day the calendar shows is the day of a line without one", () => {
    expect(draft("dentist", { kind: "event" }, getState(), { day: "2027-01-08" }).date).toBe("2027-01-08");
    expect(draft("bins", { kind: "task" }, getState(), { day: "2027-01-08" }).date).toBe("2027-01-08");
  });

  it("a poll needs somebody to vote: it goes to a shared space", () => {
    const d = draft("pizza or sushi?", {}, getState(), { spaceId: "own" });
    expect([d.kind, d.space?.id, d.options.map((o) => o.label)]).toEqual(["poll", HOME, ["Pizza", "Sushi"]]);
  });

  it("days to choose from are times, so the winner becomes the plan", () => {
    const d = draft("cinema Fri or Sat?");
    expect(d.title).toBe("Cinema?");
    expect(d.options).toHaveLength(2);
    expect(d.options.map(at)).toEqual(["2027-01-01 20:00-22:00", "2027-01-02 20:00-22:00"]);
    expect(d.options[0].label).toContain("Fri");
  });

  it("an answer that was changed is only words", () => {
    const d = draft("cinema Fri or Sat?");
    const e = draft("cinema Fri or Sat?", { answers: [d.options[0].label, "Next week"] });
    expect(e.options.map((o) => !!o.start)).toEqual([true, false]);
  });

  it("a question a yes or a no answers has those two answers", () => {
    expect(draft("should we get a dog?").options.map((o) => o.label)).toEqual(["Yes", "No"]);
  });

  it("a cost is split between you, in the money that was typed or the space's own", () => {
    const d = draft("rent 4500 kč");
    expect(d).toMatchObject({ kind: "expense", title: "Rent", minor: 450000, currency: "CZK", date: "2026-12-30" });
    expect(d.shares).toEqual([{ memberId: "me", amountMinor: 225000 }, { memberId: "tom", amountMinor: 225000 }]);
    expect(draft("pizza 24", { kind: "expense", amount: "24" }, state({ profile: { ...emptyState().profile, currency: "PLN" } })).currency).toBe("PLN");
  });

  it("nobody is asked who can't answer: alone, a name nobody joined as, yourself", () => {
    expect(draft("bins Sun", {}, getState(), { spaceId: "own" }).askable).toEqual([]);
    expect(draft("bins Sun", {}, state({ spaces: [own, alone] }), { spaceId: "alone" }).askable).toEqual([]);
    expect(draft("bins Sun", {}, state({ spaces: [own, alone] }), { spaceId: "alone" }).waiting.map((m) => m.name)).toEqual(["Eva"]);
  });

  it("a cost only one person is in is nobody's to confirm", () => {
    expect(draft("pizza 24 €", {}, getState(), { spaceId: "own" }).askable).toEqual([]);
  });

  it("reads several days as one all-day plan", () => {
    const d = draft("ski trip 8-10 Jan");
    expect([d.kind, d.allDay, isoFromMs(d.start!), isoFromMs(d.end! - 1)]).toEqual(["event", true, "2027-01-08", "2027-01-10"]);
  });
});

describe("typing on after a tap", () => {
  const read = (line: string) => readDrop(line, { today: "2026-12-30", now: "10:00", lang: "en" });
  it("keeps the taps the new words say nothing about, and lets them have the rest", () => {
    const picks: DropPicks = { date: "2027-01-04", title: "Pizza night", kind: "task", spaceId: "own" };
    expect(keepPicks(picks, read("pizza Fri"), read("pizza Fri 7pm"))).toEqual(picks);
    expect(keepPicks(picks, read("pizza Fri"), read("pizza Sat"))).toEqual({ title: "Pizza night", kind: "task", spaceId: "own" });
    expect(keepPicks({ ...picks, kind: "event" }, read("bins"), read("dinner with Tom Fri")).kind).toBeUndefined();
  });
});

describe("saving it", () => {
  const save = (line: string, ask = true, picks: DropPicks = {}, more = {}) => saveDraft(draft(line, picks, getState(), more), ask);

  it("nothing is stored before the button", () => {
    const was = getState();
    draft("pizza Fri?"); draft("milk"); draft("pizza or sushi?");
    expect(getState()).toBe(was);
  });

  it("a plan, and the question that goes with it", () => {
    const r = save("pizza Fri 7pm");
    const [e] = getState().events, [a] = getState().asks;
    expect([e.title, e.spaceId, at(e)]).toEqual(["Pizza", HOME, "2027-01-01 19:00-21:00"]);
    expect(a).toMatchObject({ kind: "event", items: [e.id], by: "me", spaceId: HOME });
    // Whoever plans it is coming.
    expect(e.rsvp).toEqual({ me: "going" });
    r.undo();
    expect([getState().events, getState().asks]).toEqual([[], []]);
  });

  it("without the question it is only a plan", () => {
    save("pizza Fri 7pm", false);
    expect(getState().asks).toEqual([]);
    expect(getState().events[0].rsvp).toBeUndefined();
  });

  it("things to buy are one question", () => {
    const r = save("milk, eggs and bread");
    expect(getState().shopping.map((x) => x.title)).toEqual(["Milk", "Eggs", "Bread"]);
    expect(getState().asks).toHaveLength(1);
    expect(getState().asks[0].items).toHaveLength(3);
    r.undo();
    expect([getState().shopping, getState().asks]).toEqual([[], []]);
  });

  it("a task with its day, its turns and whose it is", () => {
    save("bins every Tue Tom");
    expect(getState().tasks[0]).toMatchObject({ title: "Bins", assignee: "tom", due: "2027-01-05" });
    expect(getState().tasks[0].repeat).toMatchObject({ every: "week", interval: 1 });
  });

  it("a poll and a cost", () => {
    save("pizza or sushi?");
    save("rent 4500 kč");
    expect(getState().polls[0].options.map((o) => o.label)).toEqual(["Pizza", "Sushi"]);
    expect(getState().expenses[0]).toMatchObject({ title: "Rent", totalMinor: 450000, currency: "CZK", paidBy: "me" });
    expect(getState().asks.map((a) => a.kind)).toEqual(["poll", "expense"]);
    expect(getState().asks[1].items).toEqual([getState().expenses[0].id]);
  });

  it("with a link: the times to choose from, my vote on the first, and no plan yet", () => {
    replaceState(state({ spaces: [own, alone] }));
    const d = draft("pizza Fri 7pm", {}, getState(), { spaceId: "alone" });
    const r = saveDraft(d, false, true);
    expect(getState().events).toEqual([]);
    const [p] = getState().polls;
    expect(p.question).toBe("Pizza?");
    expect(p.options.length).toBeGreaterThan(1);
    expect(at(p.options[0])).toBe("2027-01-01 19:00-21:00");
    expect(p.options[0].votes).toEqual(["me"]);
    expect(r.poll).toBe(p.id);
    r.undo();
    expect(getState().polls).toEqual([]);
  });

  it("says what is missing instead of saving it", () => {
    expect(missingIn(draft("", { kind: "event" }))).toBeTruthy();
    expect(missingIn(draft("pizza", { kind: "expense" }))).toBeTruthy();
    expect(missingIn(draft("dinner", { kind: "poll", answers: ["Pizza"] }))).toBeTruthy();
    expect(missingIn(draft("pizza Fri", { from: "19:00", to: "09:00", allDay: false }))?.message).toMatch(/after it starts/);
    expect(missingIn(draft("pizza Fri", { from: "22:00", to: "02:00", allDay: false }))).toBeUndefined();
    expect(missingIn(draft("pizza Fri"))).toBeUndefined();
    expect(getState().events).toEqual([]);
  });

  it("all day is on the day the card shows, also one it found itself", () => {
    const d = draft("dinner");
    expect(d.dayFound).toBe(true);
    expect(isoFromMs(draft("dinner", { allDay: true, date: d.date }).start!)).toBe(d.date);
    const trip = draft("ski trip 3-6 Feb");
    expect([trip.until, draft("ski trip 3-6 Feb", { date: "2027-02-10" }).until]).toEqual(["2027-02-06", undefined]);
  });
  it("another type keeps the verb, the amount, the day and the hour that were typed", () => {
    expect(draft("pay rent 4500", { kind: "task" }).title).toBe("Pay rent 4500");
    expect(at(draft("cinema Fri 8pm or Sat 8pm?", { kind: "event" }))).toMatch(/^2027-01-01 20:00/);
    const d = draft("dinner Fri 7pm pizza or sushi?", { kind: "event" });
    expect([d.title, at(d)]).toEqual(["Dinner", "2027-01-01 19:00-21:00"]);
    expect(draft("dinner Fri 7pm pizza or sushi?").title).toMatch(/^Dinner, .*(7:00.PM|19:00)\?$/);
  });
  it("names who isn't asked beside who is, and offers them the link", () => {
    const three = { ...home, members: [...home.members, { id: "kai", name: "Kai" }] };
    const d = draft("pizza Fri?", {}, state({ spaces: [own, three] }));
    expect([d.askable, d.waiting.map((m) => m.name)]).toEqual([["tom"], ["Kai"]]);
  });
  it("the times that go out with a link are on the card, and none of them is one I can't make", () => {
    const busy = { id: "x", spaceId: "alone", title: "Theatre", start: atLocal("2027-01-02", "19:00"), end: atLocal("2027-01-02", "21:00"), allDay: false };
    const s = state({ spaces: [own, alone], events: [busy] }), d = draft("pizza Fri 7pm", {}, s, { spaceId: "alone" });
    expect(linkTimes(s, d, NOW).map(at)).toEqual(["2027-01-01 19:00-21:00", "2027-01-03 19:00-21:00"]);
    replaceState(s);
    saveDraft(d, false, true, NOW);
    expect(getState().polls[0].options.map(at)).toEqual(linkTimes(s, d, NOW).map(at));
  });
  it("asked here and by link: one poll for both", () => {
    const three = { ...home, members: [...home.members, { id: "kai", name: "Kai" }] };
    replaceState(state({ spaces: [own, three] }));
    const r = saveDraft(draft("pizza Fri 7pm"), true, true, NOW);
    expect(getState().asks).toMatchObject([{ kind: "poll", items: [getState().polls[0].id] }]);
    r.undo();
    expect([getState().asks, getState().polls]).toEqual([[], []]);
  });
  it("a birthday nobody gave a day asks for it instead of taking today", () => {
    const d = draft("mum birthday");
    expect([d.needsDay, d.date, missingIn(d)?.field]).toEqual([true, undefined, "time"]);
    const on = draft("mum birthday", { date: "2027-02-12" });
    expect([on.needsDay, on.date, missingIn(on)]).toEqual([undefined, "2027-02-12", undefined]);
    expect(draft("mum birthday", {}, getState(), { day: "2027-01-08" }).date).toBe("2027-01-08");
  });
  it("tapping the day it already has keeps a trip as long as it is", () => {
    const d = draft("ski trip 3-6 Feb", { date: "2027-02-03", allDay: true });
    expect([d.date, d.until]).toEqual(["2027-02-03", "2027-02-06"]);
  });
  it("says which field is missing", () => {
    expect(missingIn(draft("pizza Fri?", { kind: "poll" }))?.field).toBe("answers");
    expect(missingIn(draft("pizza Fri?", { kind: "expense" }))?.field).toBe("amount");
    expect(missingIn(draft("", { kind: "task" }))?.field).toBe("title");
  });
  it("a plan every week is only the first of them, and says so", () => {
    expect(draft("yoga every Tuesday 18:00", { kind: "event" }).onlyOnce).toBe(true);
    expect(draft("yoga every Tuesday 18:00", { kind: "task" }).onlyOnce).toBeUndefined();
  });
});
