import { beforeEach, describe, expect, it } from "vitest";
import { addDays, atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { sayChange, sayNo, sayYes } from "./askAnswer";
import { viewOf } from "./domain/asks";
import { canWait, lighterDay, makeLighter, planWord, putBack, suggested } from "./lowBattery";
import { emptyState, getState, replaceState, type AvailabilityEntry, type CalEvent, type Space, type State, type Task } from "./store";

const HOME = "home", MINE = "mine", H = 3_600_000, WED = "2026-12-30", THU = "2026-12-31", FRI = "2027-01-01", SAT = "2027-01-02";
const NOW = atLocal(WED, "10:00");
const home: Space = { id: HOME, name: "Home", kind: "couple", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: "tom", name: "Tom", account: true }] };
const own: Space = { id: MINE, name: "Personal", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] };
let n = 0;
const task = (title: string, over: Partial<Task> = {}): Task => ({ id: `t${n++}`, spaceId: HOME, title, due: WED, done: false, createdAt: 0, ...over });
const plan = (title: string, day: string, from: string, to: string, over: Partial<CalEvent> = {}): CalEvent => ({ id: `e${n++}`, spaceId: HOME, title, start: atLocal(day, from), end: atLocal(day, to), allDay: false, ...over });
const said = (memberId: string, day: string, from: string, to: string, status: "free" | "busy" = "free", spaceId = HOME): AvailabilityEntry => ({ id: `a${n++}`, spaceId, memberId, start: atLocal(day, from), end: to > from ? atLocal(day, to) : atLocal(addDays(day, 1), to), status });
const both = (day: string, from: string, to: string) => [said("me", day, from, to), said("tom", day, from, to)];
const start = (over: Partial<State> = {}) => { replaceState({ ...emptyState(), spaces: [own, home], ...over }); return getState(); };
const look = (now = NOW, canJoin = true) => lighterDay(getState(), now, canJoin);
const at = (x: { start: number; end: number } | undefined) => (x ? `${isoFromMs(x.start)} ${hhmmFromMs(x.start)}-${hhmmFromMs(x.end)}` : "none");
/** Everything but the history and who touched it last. */
const plain = (s: State) => ({ ...s, activity: [], tasks: s.tasks.map((t) => { const { editedBy: _b, editedAt: _a, ...x } = t; void _b; void _a; return x; }) });

describe("a lighter day (WCW-260)", () => {
  describe("what it proposes", () => {
    it("my own tasks for today and older ones, and those nobody has; never somebody else’s", () => {
      start({ tasks: [task("Vacuum", { assignee: "me" }), task("Return the parcel", { due: "2026-12-28", assignee: "me" }), task("Water the plants"), task("Tom’s laundry", { assignee: "tom" }), task("Tomorrow’s", { due: THU, assignee: "me" }), task("No day", { due: undefined }), task("Done", { done: true, assignee: "me" }), task("Read", { spaceId: MINE })] });
      expect(look().tasks.map((t) => t.title)).toEqual(["Return the parcel", "Vacuum", "Water the plants", "Read"]);
      expect(look().tasks.every((t) => t.waits)).toBe(true);
    });

    it("what has an hour, a due bill, a doctor or the bins stays today unless I tick it", () => {
      for (const t of [task("Parents’ evening", { time: "17:30" } as Partial<Task>), task("Check-up", { kind: "doctor" } as Partial<Task>), task("Electricity", { kind: "bills" } as Partial<Task>), task("Pay the rent"), task("Take the bins out"), task("Dishes", { repeat: { every: "day", interval: 1, start: WED } }), task("Passport", { remind: { days: 14 } }), task("Zaplatit nájem"), task("Vynést koš"), task("Wynieść śmieci"), task("Zapłacić czynsz"), task("Винести сміття"), task("Да платя наема"), task("Vzít léky")]) expect([t.title, canWait(t)]).toEqual([t.title, false]);
      for (const t of [task("Vacuum"), task("Fix the shelf", { kind: "home" } as Partial<Task>), task("Vacuum", { repeat: { every: "week", interval: 1, start: WED } }), task("Paint the fence"), task("Umýt okna"), task("Umyć okna"), task("Помити вікна"), task("Измий прозорците")]) expect([t.title, canWait(t)]).toEqual([t.title, true]);
    });

    it("the day they go to: the first one without a shift and not full", () => {
      start({ tasks: [task("Vacuum")] });
      expect(look().to).toBe(THU);
      start({ tasks: [task("Vacuum")], availability: [said("me", THU, "07:00", "19:00", "busy")] });
      expect(look().to).toBe(FRI);
      start({ tasks: [task("Vacuum"), ...[1, 2, 3].map((i) => task(`T${i}`, { due: THU, assignee: "me" }))] });
      expect(look().to).toBe(FRI);
      // The day after a night shift is for sleep.
      start({ tasks: [task("Vacuum")], availability: [said("me", WED, "22:00", "06:00", "busy")] });
      expect(look().to).toBe(FRI);
      // A shift every day: tomorrow it is.
      start({ tasks: [task("Vacuum")], availability: Array.from({ length: 8 }, (_, i) => said("me", addDays(WED, i), "07:00", "19:00", "busy")) });
      expect(look().to).toBe(THU);
    });

    it("tonight’s plan: thirty minutes of it, or the next time we both have", () => {
      start({ events: [plan("Dinner", WED, "19:00", "22:00")], availability: [...both(WED, "17:00", "23:00"), ...both(FRI, "17:00", "23:00")] });
      const [p] = look().plans;
      expect([p.title, at(p.short), at(p.later), p.asks, p.choice]).toEqual(["Dinner", `${WED} 19:00-19:30`, `${FRI} 19:00-22:00`, ["tom"], "short"]);
    });

    it("another time is for whoever asked about the plan first; mine is for all of them", () => {
      const trio: Space = { ...home, id: "trio", kind: "friends", members: [...home.members, { id: "ida", name: "Ida", account: true }] }, e = plan("Cinema", WED, "19:00", "22:00", { spaceId: "trio" });
      start({ spaces: [trio], events: [e] });
      expect(look().plans[0].asks).toEqual(["tom", "ida"]);
      start({ spaces: [trio], events: [e], asks: [{ id: "q", spaceId: "trio", kind: "event", items: [e.id], by: "ida", at: NOW - H }] });
      expect(look().plans[0].asks).toEqual(["ida"]);
      start({ spaces: [trio], events: [e], asks: [{ id: "q", spaceId: "trio", kind: "event", items: [e.id], by: "me", at: NOW - H }] });
      expect(look().plans[0].asks).toEqual(["tom", "ida"]);
    });

    it("somebody who isn’t in the app can’t say yes: that plan stays unless I say so", () => {
      const named: Space = { ...home, members: [home.members[0], { id: "tom", name: "Tom" }] };
      start({ spaces: [named], events: [plan("Dinner", WED, "19:00", "22:00")] });
      expect(look().plans[0]).toMatchObject({ asks: [], alone: false, choice: "keep" });
      start({ events: [plan("Gym", WED, "19:00", "20:00", { spaceId: MINE })] });
      expect(look().plans[0]).toMatchObject({ asks: [], alone: true, choice: "keep" });
    });

    it("nothing later that night, nothing I said no to, nothing running, nothing that lasts all day, nothing tomorrow", () => {
      start({ events: [plan("Over", WED, "08:00", "09:00"), plan("Running", WED, "09:30", "11:00"), plan("No", WED, "18:00", "20:00", { rsvp: { me: "no" } }), plan("Trip", WED, "00:00", "23:59", { allDay: true }), plan("Thursday", THU, "19:00", "21:00")] });
      expect(look().plans).toEqual([]);
      start({ events: [plan("Dinner", WED, "19:00", "21:00")], availability: both(WED, "17:00", "23:00") });
      expect(at(look().plans[0].later)).toBe("none");
    });

    it("a plan of half an hour can only move", () => {
      start({ events: [plan("Tea", WED, "19:00", "19:30")], availability: both(FRI, "18:00", "22:00") });
      const [p] = look().plans;
      expect([p.short, at(p.later), p.choice]).toEqual([undefined, `${FRI} 19:00-19:30`, "later"]);
    });

    it("a plan of many stays unless I say so: one tired person doesn’t shorten it for five", () => {
      const crowd: Space = { ...home, id: "crowd", kind: "friends", members: [...home.members, { id: "ida", name: "Ida", account: true }] };
      start({ spaces: [crowd], events: [plan("Board games", WED, "19:00", "22:00", { spaceId: "crowd" })] });
      expect(look().plans[0].choice).toBe("keep");
      expect(at(look().plans[0].short)).toBe(`${WED} 19:00-19:30`);
    });

    it("a plan of my own asks nobody and stays unless I say so", () => {
      start({ events: [plan("Gym", WED, "18:00", "19:30", { spaceId: MINE })] });
      const [p] = look().plans;
      expect([p.asks, p.choice, at(p.short), at(p.later)]).toEqual([[], "keep", `${WED} 18:00-18:30`, `${THU} 18:00-19:30`]);
    });

    it("a name nobody has joined as can’t be asked", () => {
      start({ spaces: [{ ...home, members: [home.members[0], { id: "tom", name: "Tom" }] }], events: [plan("Dinner", WED, "19:00", "21:00")] });
      expect([look().plans[0].asks, look().plans[0].choice]).toEqual([[], "keep"]);
      expect(look(NOW, false).plans[0].asks).toEqual(["tom"]);
    });

    it("sleep after a night shift, the one behind me or the one ahead", () => {
      start({ availability: [said("me", "2026-12-29", "22:00", "06:00", "busy")] });
      expect(at(look().sleep)).toBe(`${WED} 06:00-13:00`);
      start({ availability: [said("me", WED, "22:00", "06:00", "busy")] });
      expect(at(look().sleep)).toBe(`${THU} 06:00-13:00`);
      start({ availability: [said("me", WED, "07:00", "19:00", "busy")] });
      expect(look().sleep).toBeUndefined();
      start({ availability: [said("tom", "2026-12-29", "22:00", "06:00", "busy")] });
      expect(look().sleep).toBeUndefined();
      // Over already, or marked by hand.
      start({ availability: [said("me", "2026-12-29", "22:00", "06:00", "busy")] });
      expect(look(atLocal(WED, "13:30")).sleep).toBeUndefined();
      start({ availability: [said("me", "2026-12-29", "22:00", "06:00", "busy"), said("me", WED, "06:00", "13:00", "busy")] });
      expect(look().sleep).toBeUndefined();
    });

    it("a plan and a task in that sleep make way for it", () => {
      start({ tasks: [task("Collect the parcel", { time: "11:00" } as Partial<Task>), task("Vet", { time: "12:00", kind: "vet" } as Partial<Task>)], events: [plan("Brunch", WED, "11:00", "12:30")], availability: [said("me", "2026-12-29", "22:00", "06:00", "busy"), ...both(SAT, "09:00", "15:00")] });
      const l = look();
      expect([at(l.plans[0].later), l.plans[0].choice]).toEqual([`${SAT} 11:00-12:30`, "later"]);
      expect(l.tasks.map((t) => [t.title, t.waits])).toEqual([["Collect the parcel", true], ["Vet", false]]);
    });

    it("no plan tonight: the next time together, from tomorrow on", () => {
      start({ availability: [...both(WED, "17:00", "23:00"), ...both(FRI, "16:00", "23:00")] });
      expect(at(look().next)).toBe(`${FRI} 18:00-20:00`);
      start({ tasks: [task("Vacuum")] });
      expect(look().next).toBeUndefined();
    });

    it("changes nothing by looking", () => {
      const was = start({ tasks: [task("Vacuum")], events: [plan("Dinner", WED, "19:00", "22:00")], availability: both(FRI, "17:00", "23:00") });
      suggested(look());
      expect(getState()).toBe(was);
    });
  });

  describe("with my yes", () => {
    let was: State;
    beforeEach(() => {
      was = start({
        tasks: [task("Vacuum", { id: "vac", assignee: "me", note: "Under the bed too" } as Partial<Task>), task("Pay the rent", { id: "rent" }), task("Bins", { id: "wk", repeat: { every: "week", interval: 1, start: WED } })],
        events: [plan("Dinner", WED, "19:00", "22:00", { id: "din", rsvp: { me: "going", tom: "going" } })],
        availability: [said("me", "2026-12-29", "22:00", "06:00", "busy"), ...both(FRI, "17:00", "23:00")],
      });
    });
    const go = (over: Partial<ReturnType<typeof suggested>> = {}) => { const l = look(); return makeLighter(l, { ...suggested(l), ...over }, NOW); };
    const event = () => getState().events[0];

    it("moves what I ticked and nothing else", () => {
      const l = look();
      expect(suggested(l)).toEqual({ tasks: ["vac"], to: FRI === l.to ? FRI : l.to, plans: { din: "short" }, sleep: true, tells: true });
      const d = go();
      const [vac, rent, wk] = getState().tasks;
      expect([vac.due, rent.due, wk.due]).toEqual([l.to, WED, WED]);
      expect(vac).toMatchObject({ title: "Vacuum", note: "Under the bed too", assignee: "me", editedBy: "me" });
      expect(d.tasks).toEqual([{ id: "vac", from: WED, to: l.to }]);
    });

    it("asks about the plan and leaves it where it is", () => {
      go();
      expect(event()).toEqual(was.events[0]);
      expect(getState().asks).toMatchObject([{ kind: "event", items: ["din"], by: "me", start: atLocal(WED, "19:00"), end: atLocal(WED, "19:30"), why: "low_battery" }]);
    });

    it("says why only when I want it to", () => {
      go({ tells: false });
      expect(getState().asks[0].why).toBeUndefined();
    });

    it("marks the sleep as busy, for me alone, and it isn’t taken for another night shift", () => {
      go();
      const rest = getState().availability.filter((a) => !was.availability.includes(a));
      expect(rest.map((a) => [a.memberId, a.status, a.spaceId, at(a)])).toEqual([["me", "busy", HOME, `${WED} 06:00-13:00`]]);
      expect(look().sleep).toBeUndefined();
    });

    it("one tap puts all of it back before anybody has answered", () => {
      const d = go();
      putBack(d);
      expect(plain(getState())).toEqual(plain(was));
      expect(getState().activity).toEqual(was.activity);
    });

    it("Tom says yes: the plan is short; back again, he is asked anew and nothing of mine is left behind", () => {
      const d = go(), s = getState();
      expect(planWord(s, d.plans[0], NOW)).toEqual({ is: "waiting" });
      // On his phone he is "me": answer as him here by turning the ask round.
      yesFromTom();
      expect(at(event())).toBe(`${WED} 19:00-19:30`);
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "yes", by: "tom" });
      putBack(d);
      expect(at(event())).toBe(`${WED} 19:00-22:00`);
      const [ask] = getState().asks;
      expect(getState().asks).toHaveLength(1);
      expect(ask).toMatchObject({ kind: "event", items: ["din"], by: "me" });
      expect(ask.start).toBeUndefined();
    });

    it("Tom says no: the plan stays, and putting the rest back leaves it", () => {
      const d = go();
      noFromTom();
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "no", by: "tom" });
      putBack(d);
      expect(plain(getState())).toEqual(plain(was));
    });

    it("Tom moves it somewhere else: his time stands, also after Undo", () => {
      const d = go();
      changeFromTom({ start: atLocal(SAT, "19:00"), end: atLocal(SAT, "21:00") });
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "change", by: "tom" });
      putBack(d);
      expect(at(event())).toBe(`${SAT} 19:00-21:00`);
      expect(getState().asks).toEqual([]);
    });

    it("leaves alone what somebody changed since: a task done, moved or gone", () => {
      const l = look(), d = makeLighter(l, { ...suggested(l), tasks: ["vac", "rent", "wk"] }, NOW);
      const [vac, rent, wk] = getState().tasks;
      replaceState({ ...getState(), tasks: [{ ...vac, done: true }, { ...rent, due: SAT }] });
      void wk;
      putBack(d);
      expect(getState().tasks.map((t) => [t.id, t.due, t.done])).toEqual([["vac", l.to, true], ["rent", SAT, false]]);
    });

    it("keeps the rhythm of a chore that comes round", () => {
      const l = look();
      makeLighter(l, { ...suggested(l), tasks: ["wk"] }, NOW);
      expect(getState().tasks[2]).toMatchObject({ due: l.to, repeat: { start: WED } });
    });

    it("nothing ticked changes nothing", () => {
      const l = look(), before = getState();
      const d = makeLighter(l, { tasks: [], to: l.to, plans: { din: "keep" }, sleep: false, tells: true }, NOW);
      expect(getState()).toBe(before);
      expect([d.tasks, d.plans, d.rest]).toEqual([[], [], []]);
    });
  });

  it("a plan nobody else can answer moves at once, and back", () => {
    const was = start({ events: [plan("Gym", WED, "18:00", "19:30", { id: "gym", spaceId: MINE })] });
    const l = look(), d = makeLighter(l, { ...suggested(l), plans: { gym: "short" } }, NOW);
    expect(at(getState().events[0])).toBe(`${WED} 18:00-18:30`);
    expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "done" });
    putBack(d);
    expect(plain(getState())).toEqual(plain(was));
  });

  it("asked once tonight, it doesn’t offer the same plan again", () => {
    start({ events: [plan("Dinner", WED, "19:00", "22:00")] });
    const l = look();
    makeLighter(l, suggested(l), NOW);
    expect(look().plans).toEqual([]);
  });
});

/** The other side of my question: the same planner, seen from Tom’s phone. */
const swap = (id: string) => (id === "me" ? "alex" : id === "tom" ? "me" : id);
const flip = (s: State, f: (id: string) => string): State => ({
  ...s,
  spaces: s.spaces.map((x) => ({ ...x, owner: f(x.owner!), members: x.members.map((m) => ({ ...m, id: f(m.id), account: true })) })),
  events: s.events.map((e) => (e.rsvp ? { ...e, rsvp: Object.fromEntries(Object.entries(e.rsvp).map(([k, v]) => [f(k), v])) } : e)),
  asks: s.asks.map((a) => ({ ...a, by: f(a.by), ...(a.answers ? { answers: Object.fromEntries(Object.entries(a.answers).map(([k, v]) => [f(k), v])) } : {}) })),
});
const back = (id: string) => (id === "me" ? "tom" : id === "alex" ? "me" : id);
function asTom(answer: (s: State) => void) {
  const mine = getState();
  replaceState(flip(mine, swap));
  answer(getState());
  replaceState({ ...flip(getState(), back), spaces: mine.spaces });
}
const view = (s: State) => viewOf(s, s.asks[s.asks.length - 1], NOW, true)!;
const yesFromTom = () => asTom((s) => sayYes(s, view(s)));
const noFromTom = () => asTom((s) => sayNo(s, view(s)));
const changeFromTom = (to: { start: number; end: number }) => asTom((s) => sayChange(s, view(s), to));
void H;
