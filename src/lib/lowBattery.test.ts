import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { sayChange, sayNo, sayYes } from "./askAnswer";
import { viewOf, waitingForMe } from "./domain/asks";
import { canWait, lighterDay, makeLighter, planWord, putBack, stillAsked, suggested, takeLateYes } from "./lowBattery";
import { dropLow, noteLow, parseLow } from "./lowDay";
import { changePlan } from "./savePlan";
import { emptyState, getState, replaceState, type AvailabilityEntry, type CalEvent, type Space, type State, type Task } from "./store";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
beforeEach(() => store.clear());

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

    it("care for a child, an animal or my health is for today, and so is what says so itself", () => {
      const stays = [
        "Pick up Mia from kindergarten", "Collect the kids from school", "Give Tom his antibiotics", "Insulin", "Feed the cat", "Walk the dog", "Pick up prescription", "Renew parking permit (last day)", "Pack for tomorrow’s flight", "Cook dinner", "Buy food for tonight", "Put out the recycling", "Call grandma today", "Nappies",
        "Vyzvednout děti ze školky", "Vyzvednout Miu ze školy", "Vzít prášky", "Antibiotika", "Nakrmit kočku", "Vyvenčit psa", "Zavolat babičce dnes", "Uvařit večeři", "Koupit dárek k narozeninám",
        "Odebrać dziecko z przedszkola", "Odebrać dzieci ze szkoły", "Wziąć antybiotyk", "Nakarmić kota", "Wyprowadzić psa", "Ugotować obiad", "Zadzwonić dzisiaj do babci",
        "Забрати дітей зі школи", "Забрати дитину з садочка", "Випити антибіотик", "Погодувати кота", "Вигуляти собаку", "Приготувати вечерю", "Подзвонити бабусі сьогодні",
        "Вземи детето от градината", "Вземи децата от училище", "Вземи антибиотика", "Нахрани котката", "Разходи кучето", "Сготви вечеря", "Обади се на баба днес",
      ];
      expect(stays.filter((t) => canWait(task(t)))).toEqual([]);
      const waits = ["Clean the bathroom", "Pick up the dry cleaning", "Return the parcel", "Iron the shirts", "Wash the car", "Water the plants", "Vyzvednout balík", "Vyžehlit košile", "Umýt auto", "Zalít kytky", "Posprzątać łazienkę", "Odebrać paczkę", "Podlać kwiaty", "Прибрати ванну", "Забрати посилку", "Полити квіти", "Изчисти банята", "Вземи пратката", "Полей цветята"];
      expect(waits.filter((t) => !canWait(task(t)))).toEqual([]);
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
      // A day full of plans is no quieter one.
      start({ tasks: [task("Vacuum")], events: [plan("Moving day", THU, "08:00", "12:00"), plan("Lunch", THU, "12:30", "15:00")] });
      expect(look().to).toBe(FRI);
      start({ tasks: [task("Vacuum")], events: [plan("Moving day", THU, "08:00", "12:00", { rsvp: { me: "no" } }), plan("Lunch", THU, "12:30", "15:00")] });
      expect(look().to).toBe(THU);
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

    it("my own plan goes only to hours that are mine: not into a shift, a to-do with an hour or the time it has", () => {
      const yoga = plan("Yoga", THU, "11:00", "12:00", { spaceId: MINE }), night = said("me", WED, "22:00", "06:00", "busy", MINE);
      start({ events: [yoga], availability: [night] });
      expect([look().to, at(look().plans[0].later), look().plans[0].choice]).toEqual([FRI, `${FRI} 11:00-12:00`, "later"]);
      start({ events: [yoga], availability: [night, said("me", FRI, "10:00", "13:00", "busy")] });
      expect(look().plans).toEqual([]);
      start({ events: [yoga], availability: [night], tasks: [task("Dentist", { due: FRI, time: "11:00", assignee: "me" } as Partial<Task>)] });
      expect(look().plans).toEqual([]);
      // Half past midnight belongs to tonight, and tomorrow at that hour is this very time.
      start({ events: [plan("Night train", THU, "00:30", "02:00", { spaceId: MINE })] });
      expect(at(look().plans[0].later)).toBe("none");
    });

    it("a plan of many in my sleep stays too, unless I say so", () => {
      const crowd: Space = { ...home, id: "crowd", kind: "friends", members: [...home.members, { id: "ida", name: "Ida", account: true }] };
      start({ spaces: [crowd], events: [plan("Brunch", THU, "11:00", "13:00", { spaceId: "crowd" })], availability: [said("me", WED, "22:00", "06:00", "busy", "crowd"), ...["me", "tom", "ida"].map((m) => said(m, SAT, "10:00", "15:00", "free", "crowd"))] });
      expect([at(look().plans[0].later), look().plans[0].choice]).toEqual([`${SAT} 11:00-13:00`, "keep"]);
    });

    it("what Tom asks me about already is answered there, not here", () => {
      const e = plan("Dinner", WED, "19:00", "22:00", { id: "din" });
      start({ events: [e], asks: [{ id: "q", spaceId: HOME, kind: "event", items: ["din"], by: "tom", at: NOW - H, start: e.start, end: e.start + H / 2, why: "low_battery" }] });
      expect(look().plans).toEqual([]);
      start({ events: [e], asks: [{ id: "q", spaceId: HOME, kind: "event", items: ["din"], by: "tom", at: NOW - H, start: e.start, end: e.start + H / 2, answers: { me: "no" } }] });
      expect(look().plans).toHaveLength(1);
    });

    it("a plan that is on already is named, and the day isn’t called light", () => {
      start({ events: [plan("Dinner", WED, "19:00", "22:00")], availability: both(FRI, "17:00", "23:00") });
      const l = look(atLocal(WED, "19:05"));
      expect([l.plans, l.running]).toEqual([[], { title: "Dinner", end: atLocal(WED, "22:00") }]);
      expect(look(atLocal(WED, "18:55")).running).toBeUndefined();
    });

    it("a plan in my sleep that has nowhere to go is named beside it", () => {
      start({ events: [plan("Vet for Rex", THU, "10:00", "10:30", { id: "vet" })], availability: [said("me", WED, "22:00", "06:00", "busy")] });
      expect(look().plans).toEqual([]);
      expect(look().sleep?.over).toEqual([{ id: "vet", title: "Vet for Rex", start: atLocal(THU, "10:00") }]);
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

    it("a busy evening has a next time together too, also a shorter one", () => {
      start({ events: [plan("Dinner", WED, "19:00", "22:00")], availability: both(SAT, "16:00", "18:00") });
      expect([at(look().plans[0].later), at(look().next)]).toEqual(["none", `${SAT} 16:00-18:00`]);
      // Another day for the plan itself is that time.
      start({ events: [plan("Dinner", WED, "19:00", "22:00")], availability: both(FRI, "17:00", "23:00") });
      expect([at(look().plans[0].later), at(look().next)]).toEqual([`${FRI} 19:00-22:00`, `${FRI} 19:00-22:00`]);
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
      expect(d.tasks).toEqual([{ id: "vac", from: WED, to: l.to, who: "me" }]);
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
      putBack(d, NOW);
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
      putBack(d, NOW);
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
      putBack(d, NOW);
      expect(plain(getState())).toEqual(plain(was));
    });

    it("Tom moves it somewhere else: his time stands, also after Undo", () => {
      const d = go();
      changeFromTom({ start: atLocal(SAT, "19:00"), end: atLocal(SAT, "21:00") });
      // It is a question back to me; dinner stands until I say yes, and then it is his time.
      expect(at(event())).toBe(`${WED} 19:00-22:00`);
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "change", by: "tom" });
      const [q] = waitingForMe(getState(), NOW, true);
      expect(q.ask).toMatchObject({ by: "tom", start: atLocal(SAT, "19:00") });
      sayYes(getState(), q);
      expect(at(event())).toBe(`${SAT} 19:00-21:00`);
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "moved" });
      expect(putBack(d, NOW).map((e) => e.id)).toEqual(["din"]);
      expect(at(event())).toBe(`${SAT} 19:00-21:00`);
    });
    it("I move it myself and back again: nobody is asked any more, it stays as planned", () => {
      const d = go(), was = event();
      changePlan(event(), { ...event(), start: atLocal(SAT, "19:00"), end: atLocal(SAT, "21:00") });
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "moved" });
      changePlan(event(), { ...event(), start: was.start, end: was.end });
      expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "passed" });
    });

    it("once its old time has begun a plan stays where we agreed it is; the rest goes back", () => {
      for (const [plans, there] of [[{ din: "short" }, `${WED} 19:00-19:30`], [{ din: "later" }, `${FRI} 19:00-22:00`]] as const) {
        replaceState(was);
        const d = go({ plans });
        yesFromTom();
        expect(putBack(d, atLocal(WED, "20:30")).map((e) => e.id)).toEqual(["din"]);
        expect(at(event())).toBe(there);
        expect(getState().tasks[0].due).toBe(WED);
        expect(getState().asks.every((a) => !!a.start === false)).toBe(true);
      }
    });

    it("says nothing of a plan that is back where it was", () => {
      const d = go();
      expect(putBack(d, NOW)).toEqual([]);
    });

    it("a task somebody has taken on since is theirs", () => {
      const s0 = start({ tasks: [task("Water the plants", { id: "pl" })] }), l = look(), d = makeLighter(l, suggested(l), NOW);
      void s0;
      replaceState({ ...getState(), tasks: [{ ...getState().tasks[0], assignee: "tom" }] });
      putBack(d, NOW);
      expect(getState().tasks[0]).toMatchObject({ due: l.to, assignee: "tom" });
    });

    it("leaves alone what somebody changed since: a task done, moved or gone", () => {
      const l = look(), d = makeLighter(l, { ...suggested(l), tasks: ["vac", "rent", "wk"] }, NOW);
      const [vac, rent, wk] = getState().tasks;
      replaceState({ ...getState(), tasks: [{ ...vac, done: true }, { ...rent, due: SAT }] });
      void wk;
      putBack(d, NOW);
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

  it("my own plan goes back to its hour also when that has begun: nobody has to be asked again", () => {
    for (const choice of ["short", "later"] as const) {
      start({ events: [plan("Gym", WED, "18:00", "20:00", { id: "gym", spaceId: MINE })] });
      const l = look(), d = makeLighter(l, { ...suggested(l), plans: { gym: choice } }, NOW);
      expect(at(getState().events[0])).not.toBe(`${WED} 18:00-20:00`);
      expect(putBack(d, atLocal(WED, "18:10"))).toEqual([]);
      expect(at(getState().events[0])).toBe(`${WED} 18:00-20:00`);
    }
  });

  describe("a yes that was on its way when I took it back", () => {
    let d: ReturnType<typeof makeLighter>;
    const din = () => getState().events[0];
    beforeEach(() => {
      start({ events: [plan("Dinner", WED, "19:00", "22:00", { id: "din", rsvp: { me: "going", tom: "going" } })] });
      const l = look();
      d = makeLighter(l, suggested(l), NOW);
    });
    /** Tom's phone moved it before it knew that nobody asks any more. */
    const arrives = () => replaceState({ ...getState(), events: [{ ...din(), ...d.plans[0].to, rsvp: { me: "going" } }] });

    it("is one to look out for as long as no yes has come", () => {
      expect(stillAsked(d)).toEqual(d.plans);
      arrives();
      expect(stillAsked(d)).toEqual([]);
    });
    it("puts the plan back when it comes, however late, and Tom is asked again", () => {
      const late = stillAsked(d);
      putBack(d, NOW);
      takeLateYes(late, NOW + H);
      expect([at(din()), getState().asks]).toEqual([`${WED} 19:00-22:00`, []]);
      arrives();
      takeLateYes(late, NOW + 2 * H);
      expect(at(din())).toBe(`${WED} 19:00-22:00`);
      expect(getState().asks).toMatchObject([{ kind: "event", items: ["din"], by: "me" }]);
    });
    it("is none when we agreed on that time anew since: the plan stays, and so does the next one", () => {
      const again = (over: object) => ({ id: "new", spaceId: HOME, kind: "event" as const, items: ["din"], at: NOW + H, ...d.plans[0].to, ...over });
      for (const [q, stays] of [[again({ by: "tom", answers: { me: "yes" } }), true], [again({ by: "me", answers: { tom: "yes" } }), true], [again({ by: "tom" }), false], [again({ by: "tom", ...d.plans[0].was }), false]] as [ReturnType<typeof again> & { by: string }, boolean][]) {
        start({ events: [plan("Dinner", WED, "19:00", "22:00", { id: "din", rsvp: { me: "going", tom: "going" } })] });
        const l = look();
        d = makeLighter(l, suggested(l), NOW);
        noteLow("ana", d);
        const late = stillAsked(d);
        putBack(d, NOW);
        dropLow(NOW, late);
        replaceState({ ...getState(), asks: [q] });
        arrives();
        takeLateYes(late, NOW + 2 * H, true);
        expect(at(din())).toBe(stays ? `${WED} 19:00-19:30` : `${WED} 19:00-22:00`);
        expect(parseLow(localStorage.getItem("wcw-low-battery-v1")).back).toBeUndefined();
      }
    });
    it("comes after the old time has begun: then it stays short", () => {
      const late = stillAsked(d);
      putBack(d, NOW);
      arrives();
      takeLateYes(late, atLocal(WED, "19:05"));
      expect(at(din())).toBe(`${WED} 19:00-19:30`);
    });
  });

  it("a plan nobody else can answer moves at once, and back", () => {
    const was = start({ events: [plan("Gym", WED, "18:00", "19:30", { id: "gym", spaceId: MINE })] });
    const l = look(), d = makeLighter(l, { ...suggested(l), plans: { gym: "short" } }, NOW);
    expect(at(getState().events[0])).toBe(`${WED} 18:00-18:30`);
    expect(planWord(getState(), d.plans[0], NOW)).toEqual({ is: "done" });
    putBack(d, NOW);
    expect(plain(getState())).toEqual(plain(was));
  });

  describe("a plan of three that I ask about", () => {
    const crowd: Space = { ...home, id: "crowd", kind: "friends", members: [...home.members, { id: "ida", name: "Ida", account: true }] };
    const word = (d: ReturnType<typeof makeLighter>) => planWord(getState(), d.plans[0], NOW);
    const says = (answers: Record<string, "yes" | "no" | "change">) => replaceState({ ...getState(), asks: getState().asks.map((a) => ({ ...a, answers })) });
    let d: ReturnType<typeof makeLighter>;
    beforeEach(() => {
      start({ spaces: [crowd], events: [plan("Cinema", WED, "19:00", "22:00", { id: "cin", spaceId: "crowd" })] });
      const l = look();
      d = makeLighter(l, { ...suggested(l), plans: { cin: "short" } }, NOW);
    });
    it("waits for all of them, and one no settles it", () => {
      says({ tom: "yes" });
      expect(word(d)).toEqual({ is: "waiting" });
      says({ tom: "yes", ida: "no" });
      expect(word(d)).toEqual({ is: "no", by: "ida" });
    });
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
