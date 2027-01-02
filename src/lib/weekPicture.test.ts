// WCW-262: what is on the picture of a week. In zones with a clock change, half-hour offsets and none at all.
import { afterAll, describe, expect, it } from "vitest";
import { addDays, atLocal, intervalFrom } from "./dates";
import type { KeptLog } from "./domain/kept";
import { emptyState, ME, type AvailabilityEntry, type CalEvent, type Space, type State } from "./store";
import { isAhead, pictureSpaces, weekPictureOf, type WeekPicture } from "./weekPicture";

const HOME = "home";
const WEEK = "2027-05-17"; // a Monday
const day = (n: number) => addDays(WEEK, n);
let n = 0;
const said = (who: string, iso: string, from: string, to: string, status: "free" | "busy", over: Partial<AvailabilityEntry> = {}): AvailabilityEntry => ({ id: `a${++n}`, spaceId: HOME, memberId: who, status, ...intervalFrom(iso, from, to), ...over });
const plan = (title: string, iso: string, from: string, to: string, over: Partial<CalEvent> = {}): CalEvent => ({ id: title, spaceId: HOME, title, allDay: false, ...intervalFrom(iso, from, to), ...over });
const couple: Space = { id: HOME, name: "Us", kind: "couple", createdAt: 0, owner: ME, members: [{ id: ME, name: "Alex" }, { id: "ana", name: "Ana", account: true }] };
const state = (over: Partial<State>, space = couple): State => ({ ...emptyState(), spaces: [space], ...over });
/** Looked at a week before, unless a test says when. */
const of = (over: Partial<State>, { space = couple, log = {}, week = WEEK, now }: { space?: Space; log?: KeptLog; week?: string; now?: number } = {}): WeekPicture => {
  const s = state(over, space);
  return weekPictureOf(s, s.spaces[0], week, log, now ?? atLocal(addDays(week, -7), "12:00"));
};
/** "Wed 18-22": where something stands in its column, by the clock on the wall. */
const at = (x: { col: number; from: number; to: number }) => `${x.col} ${+(x.from * 24 + 6).toFixed(2)}-${+(x.to * 24 + 6).toFixed(2)}`;
const both = (iso: string, from: string, to: string) => [said(ME, iso, from, to, "free"), said("ana", iso, from, to, "free")];

const HERE = process.env.TZ;
afterAll(() => { process.env.TZ = HERE; });

for (const zone of ["Europe/Prague", "America/New_York", "Asia/Kolkata"]) {
  describe(`the picture of a week, in ${zone}`, () => {
    const inZone = (name: string, run: () => void) => it(name, () => { process.env.TZ = zone; run(); });

    inZone("has seven days from its first one", () => {
      expect(of({}).days).toEqual([0, 1, 2, 3, 4, 5, 6].map(day));
    });

    inZone("shows where everybody is free, and names those days", () => {
      const p = of({ availability: [...both(day(2), "18:00", "22:00"), said(ME, day(3), "18:00", "22:00", "free"), said("ana", day(3), "20:00", "23:00", "free")] });
      expect(p.free.map(at)).toEqual(["2 18-22", "3 20-22"]);
      expect(p.freeDays).toEqual([2, 3]);
    });

    inZone("never takes a time nobody said anything about for free", () => {
      const p = of({ availability: [said(ME, day(2), "18:00", "22:00", "free")] });
      expect(p.free).toEqual([]);
      expect(p.busy).toEqual([]);
    });

    inZone("less than an hour is no time together", () => {
      expect(of({ availability: [...both(day(2), "18:00", "18:45"), ...both(day(4), "18:00", "19:00")] }).freeDays).toEqual([4]);
    });

    inZone("a whole free day belongs to that day, not to the night before it", () => {
      const p = of({ availability: both(day(5), "00:00", "00:00") });
      expect(p.free.map(at)).toEqual(["5 6-24"]);
      expect(p.freeDays).toEqual([5]);
    });

    inZone("an evening that goes on into the night stays one stretch, in its own column", () => {
      const p = of({ availability: [...both(day(4), "20:00", "00:00"), ...both(day(5), "00:00", "02:00")] });
      expect(p.free.map(at)).toEqual(["4 20-26"]);
      expect(p.freeDays).toEqual([4]);
    });

    inZone("what begins in the last hour before midnight doesn't make a free day", () => {
      expect(of({ availability: [...both(day(4), "23:30", "00:00"), ...both(day(5), "00:00", "04:00")] }).freeDays).toEqual([]);
    });

    inZone("a night shift is whole in the column it begins in", () => {
      const p = of({ availability: [said(ME, day(0), "22:00", "06:00", "busy"), said(ME, day(1), "19:00", "07:00", "busy")] });
      expect(p.busy.map(at)).toEqual(["0 22-30", "1 19-30", "2 6-7"]);
    });

    inZone("one tone for all of us: hours that lie over each other are one stretch", () => {
      const p = of({ availability: [said(ME, day(0), "08:00", "16:00", "busy"), said("ana", day(0), "14:00", "22:00", "busy"), said("ana", day(0), "22:00", "23:00", "busy")] });
      expect(p.busy.map(at)).toEqual(["0 8-23"]);
    });

    inZone("the last night runs to its end, and what lies outside the week isn't there", () => {
      const p = of({ availability: [said(ME, day(-1), "22:00", "06:00", "busy"), said(ME, day(-1), "19:00", "07:00", "busy"), said("ana", day(6), "22:00", "06:00", "busy"), said("ana", day(7), "08:00", "16:00", "busy")] });
      expect(p.busy.map(at)).toEqual(["0 6-7", "6 22-30"]);
    });

    inZone("the sleep after a night shift is no time together", () => {
      const p = of({ availability: [said(ME, day(0), "22:00", "06:00", "busy"), ...both(day(1), "08:00", "22:00")] });
      expect(p.free.map(at)).toEqual(["1 13-22"]);
    });

    inZone("a plan of ours takes its time, and so does a to-do somebody has to be at", () => {
      const availability = both(day(2), "16:00", "22:00");
      expect(of({ availability, events: [plan("Dinner", day(2), "18:00", "20:00")] }).free.map(at)).toEqual(["2 16-18", "2 20-22"]);
      const dentist = (assignee: string) => of({ availability, tasks: [{ id: "t", spaceId: HOME, title: "Dentist", due: day(2), time: "17:00", mins: 60, assignee, done: false, createdAt: 0 }] });
      for (const who of [ME, "ana"]) expect(dentist(who).free.map(at)).toEqual(["2 16-17", "2 18-22"]);
      expect(dentist(ME).busy.map(at)).toEqual(["2 17-18"]);
      // Free time of both of us doesn't make her hour mine to send around.
      expect(dentist("ana").busy).toEqual([]);
    });
  });
}

describe("what only I can see", () => {
  it("leaves no mark on it: my plans elsewhere and my private to-dos", () => {
    process.env.TZ = "Europe/Prague";
    const free = both(day(5), "10:00", "22:00");
    const personal: Space = { id: "mine", name: "Personal", kind: "personal", createdAt: 0, owner: ME, members: [{ id: ME, name: "Alex" }] };
    const s = state({ availability: free, events: [plan("Ring fitting", day(5), "14:00", "16:00", { spaceId: "mine" })], tasks: [{ id: "t", spaceId: HOME, title: "Buy the ring", due: day(5), time: "11:00", assignee: ME, private: true, done: false, createdAt: 0 }] });
    s.spaces.push(personal);
    const p = weekPictureOf(s, couple, WEEK, {}, 0);
    expect(p.free.map(at)).toEqual(["5 10-22"]);
    expect(p.busy).toEqual([]);
    expect(p.plans).toEqual([]);
    expect(p.hasMineUnder).toBe(true); // the sheet tells me, the picture doesn't
    expect(weekPictureOf(state({ availability: free }), couple, WEEK, {}, 0).hasMineUnder).toBe(false);
  });
});

describe("the shifts between us", () => {
  const shifts = (availability: AvailabilityEntry[], o: Parameters<typeof of>[1] = {}) => of({ availability: [...availability, said(ME, day(5), "10:00", "10:30", "busy")] }, o).shifts.map((x) => `${x.kind} ${x.count}`); // I have said something too
  it("are counted over everybody, never whose", () => {
    expect(shifts([said(ME, day(0), "22:00", "06:00", "busy"), said("ana", day(1), "19:00", "07:00", "busy"), said(ME, day(3), "06:00", "14:00", "busy"), said("ana", day(3), "14:00", "22:00", "busy"), said("ana", day(4), "07:00", "19:00", "busy")]))
      .toEqual(["early 1", "day 1", "late 1", "night 2"]);
  });
  const four = [0, 1, 2, 3];
  it("a kind counts once a day: two of us on the same night would say that nobody is home", () => {
    expect(shifts([said(ME, day(1), "19:00", "07:00", "busy"), said("ana", day(1), "19:00", "07:00", "busy"), said("ana", day(3), "19:00", "07:00", "busy")])).toEqual(["night 2"]);
  });
  it("hours that are nobody's rota are a shift where somebody has them on three days, in this week or the four around it", () => {
    const nights = (ds: number[]) => ds.map((d) => said("ana", day(d), "20:30", "04:15", "busy"));
    expect(shifts(nights([1]))).toEqual([]); // one long evening out
    expect(shifts(nights([1, 2]))).toEqual([]); // a weekend of them
    expect(shifts(nights([1, 2, 3]))).toEqual(["night 3"]);
    expect(shifts(nights([1, -6, 15]))).toEqual(["night 1"]); // a rota that turns
    expect(shifts(nights([1, -29, 40]))).toEqual([]);
    expect(shifts([said("ana", day(1), "05:30", "13:30", "busy"), said(ME, day(2), "05:30", "13:30", "busy"), said(ME, day(3), "05:30", "13:30", "busy")])).toEqual([]); // two people
    expect(shifts([said("ana", day(1), "02:00", "05:00", "busy"), ...four.map((d) => said(ME, day(d), "18:00", "19:00", "busy"))])).toEqual([]);
  });
  it("an ordinary working day is no shift, and neither is school: what lies between half past seven and six", () => {
    for (const [from, to] of [["09:00", "17:00"], ["08:00", "16:30"], ["07:30", "14:00"], ["10:00", "18:00"]] as const) expect(shifts(four.map((d) => said("ana", day(d), from, to, "busy")))).toEqual([]);
    expect(shifts(four.map((d) => said("ana", day(d), "07:00", "15:00", "busy")))).toEqual(["day 4"]);
    expect(shifts(four.map((d) => said("ana", day(d), "11:00", "20:00", "busy")))).toEqual(["day 4"]);
  });
  it("days away are no shifts, however often", () => {
    expect(shifts([0, 1, 5, 6].map((d) => said(ME, day(d), "08:00", "22:00", "busy")))).toEqual([]); // Today's own "Away"
    expect(shifts([0, 1, 5, 6].map((d) => said("ana", day(d), "18:00", "09:00", "busy")))).toEqual([]); // nights at the grandparents'
  });
  it("sleep is no shift: what the app keeps free after a night, and every night of the week", () => {
    const slept = (from: string, to: string, sleep: [string, string]) => four.flatMap((d) => [said(ME, day(d), from, to, "busy"), said(ME, day(sleep[0] < from ? d + 1 : d), ...sleep, "busy")]);
    expect(shifts(slept("22:00", "06:00", ["06:00", "13:00"]))).toEqual(["night 4"]);
    expect(shifts(slept("23:00", "07:00", ["07:00", "14:00"]))).toEqual(["night 4"]);
    expect(shifts(slept("18:00", "03:00", ["03:00", "10:00"]))).toEqual(["night 4"]);
    expect(shifts([0, 1, 2, 3, 4, 5, 6].map((d) => said("ana", day(d), "23:00", "07:00", "busy")))).toEqual([]);
    expect(shifts([0, 1, 2, 3, 4, 5, 6].map((d) => said("ana", day(d), "19:00", "07:00", "busy")))).toEqual(["night 7"]);
  });
  it("hours left unticked in a link are no shift; the same hours painted are", () => {
    const link = (d: number, from: string, to: string, status: "free" | "busy") => said("ana", day(d), from, to, status);
    expect(shifts(four.flatMap((d) => [link(d, "06:00", "18:00", "busy"), link(d, "18:00", "00:00", "free"), link(d + 1, "00:00", "03:00", "busy"), link(d + 1, "03:00", "06:00", "busy")]))).toEqual([]);
    expect(shifts(four.map((d) => link(d, "06:00", "18:00", "busy")))).toEqual(["early 4"]);
    expect(shifts(four.flatMap((d) => [link(d, "06:00", "18:00", "busy"), link(d, "18:00", "22:00", "free")]))).toEqual(["early 4"]);
  });
  it("somebody who hasn't joined works too", () => {
    const family: Space = { ...couple, members: [{ id: ME, name: "Alex" }, { id: "ella", name: "Ella" }] };
    expect(shifts([said("ella", day(0), "22:00", "06:00", "busy")], { space: family })).toEqual(["night 1"]);
  });
  it("a day and a night in one is its own kind", () => {
    expect(shifts([said(ME, day(0), "08:00", "08:00", "busy")])).toEqual(["long 1"]);
    expect(shifts([said(ME, day(0), "09:00", "09:00", "busy"), said("ana", day(4), "18:00", "18:00", "busy")])).toEqual([]); // away for a day
  });
  it("the same shift said twice is one, and only those that begin in the week count", () => {
    expect(shifts([said(ME, day(0), "06:00", "14:00", "busy"), said(ME, day(0), "06:00", "14:00", "busy"), said(ME, day(-1), "22:00", "06:00", "busy"), said(ME, day(6), "22:00", "06:00", "busy"), said(ME, day(7), "06:00", "14:00", "busy")])).toEqual(["early 1", "night 1"]);
  });
});

describe("the plans", () => {
  const plans = (events: CalEvent[], o: Parameters<typeof of>[1] = {}) => of({ events }, o).plans.map((p) => `${p.col} ${p.title}`);
  it("stand on the date they begin on, in order", () => {
    expect(plans([plan("Cinema", day(5), "20:00", "22:00"), plan("Pizza", day(2), "18:00", "20:00"), plan("Flight", day(6), "04:00", "07:00"), plan("Croatia", day(4), "00:00", "00:00", { allDay: true, end: atLocal(day(7), "00:00") })]))
      .toEqual(["2 Pizza", "4 Croatia", "5 Cinema", "6 Flight"]);
  });
  it("that go on for days take all of them, an evening that ends after midnight doesn't", () => {
    const days = (e: CalEvent) => of({ events: [e] }).plans.map((p) => [p.col, p.last]);
    expect(days(plan("Vienna", day(4), "00:00", "00:00", { allDay: true, end: atLocal(day(7), "00:00") }))).toEqual([[4, 6]]);
    expect(days(plan("Vienna", day(4), "15:00", "00:00", { end: atLocal(day(6), "11:00") }))).toEqual([[4, 6]]);
    expect(days(plan("Croatia", day(-3), "00:00", "00:00", { allDay: true, end: atLocal(day(2), "00:00") }))).toEqual([[0, 1]]);
    expect(days(plan("Party", day(4), "20:00", "03:00"))).toEqual([[4, 4]]);
    expect(days(plan("Picnic", day(4), "00:00", "00:00", { allDay: true, end: atLocal(day(5), "00:00") }))).toEqual([[4, 4]]);
  });
  it("are over once they have ended, not when their day is", () => {
    const over = (hhmm: string, d = 6) => of({ events: [plan("Lunch", day(6), "12:00", "14:00"), plan("Vienna", day(4), "00:00", "00:00", { allDay: true, end: atLocal(day(7), "00:00") })] }, { now: atLocal(day(d), hhmm) }).plans.map((p) => p.isOver);
    expect(over("10:00")).toEqual([false, false]);
    expect(over("19:30")).toEqual([false, true]); // in order: Vienna, Lunch
    expect(over("08:00", 7)).toEqual([true, true]);
  });
  it("that began before the week and go on stand on its first day", () => {
    expect(plans([plan("Croatia", day(-3), "00:00", "00:00", { allDay: true, end: atLocal(day(2), "00:00") }), plan("Over", day(-3), "00:00", "00:00", { allDay: true, end: atLocal(day(0), "00:00") }), plan("Sunday night", day(-1), "20:00", "02:00")])).toEqual(["0 Croatia"]);
  });
  it("that fewer than two of us come to aren't ours", () => {
    expect(plans([plan("No", day(2), "18:00", "20:00", { rsvp: { me: "no", ana: "going" } }), plan("Alone", day(3), "18:00", "20:00", { rsvp: { ana: "no" } }), plan("Maybe", day(4), "18:00", "20:00", { rsvp: { ana: "maybe" } })])).toEqual(["4 Maybe"]);
  });
  it("that moved or didn't happen aren't there; one that happened is", () => {
    const events = [plan("Moved", day(0), "18:00", "20:00"), plan("Missed", day(1), "18:00", "20:00"), plan("Kept", day(2), "18:00", "20:00")];
    expect(plans(events, { log: { Moved: { a: "moved", day: day(0) }, Missed: { a: "missed", day: day(1) }, Kept: { a: "kept", day: day(2) } } })).toEqual(["2 Kept"]);
  });
});

describe("the days it names", () => {
  const evening = (d: number, from = "18:00", to = "22:00") => both(day(d), from, to);
  it("are those with two hours together; where there is none, those with one", () => {
    expect(of({ availability: [...evening(1, "15:00", "16:00"), ...evening(3), ...evening(5, "14:00", "16:00")] }).freeDays).toEqual([3, 5]);
    expect(of({ availability: [...evening(1, "15:00", "16:00"), ...evening(3, "15:00", "16:30")] }).freeDays).toEqual([1, 3]);
  });
  it("aren't free at hours when nobody meets", () => {
    const p = of({ availability: [...both(day(1), "06:00", "08:00"), ...both(day(2), "22:30", "00:00")] });
    expect(p.free.map(at)).toEqual(["1 6-8", "2 22.5-24"]);
    expect(p.freeDays).toEqual([]);
  });
  it("are still ahead in the week that is running, and what is over is said to be", () => {
    const availability = [...evening(0), ...evening(2), ...evening(4)];
    const wed = (hhmm: string) => of({ availability }, { now: atLocal(day(2), hhmm) });
    expect(wed("12:00")).toMatchObject({ freeDays: [2, 4], over: 2 });
    expect(wed("19:30")).toMatchObject({ freeDays: [2, 4], over: 2 });
    expect(wed("21:30")).toMatchObject({ freeDays: [4], over: 2 });
    expect(wed("12:00").free).toHaveLength(3);
  });
  it("are none in a week that is over: whoever gets it would take them for the ones to come", () => {
    const p = of({ availability: evening(2), events: [plan("Pizza", day(4), "18:00", "20:00")] }, { now: atLocal(day(9), "12:00") });
    expect(p).toMatchObject({ freeDays: [], over: 7 });
    expect(p.plans[0].isOver).toBe(true);
  });
  it("have time left beside our plans: booked is booked", () => {
    const events = [plan("Theatre", day(1), "18:00", "22:00"), plan("Coffee", day(3), "18:00", "19:00")];
    const p = of({ availability: [...evening(1), ...evening(3)], events });
    expect(p.freeDays).toEqual([3]);
    expect(p.free.map(at)).toEqual(["3 19-22"]);
    expect(of({ availability: evening(1), events }).freeDays).toEqual([]);
  });
  it("the week still runs in the night after its last day", () => {
    expect(of({ availability: evening(2) }, { now: atLocal(day(7), "03:00") })).toMatchObject({ freeDays: [], over: 6 });
  });
});

describe("a week kept from a link", () => {
  it("has no busy nights: nobody ticks three in the morning", () => {
    const p = of({ availability: [said(ME, day(1), "00:00", "03:00", "busy"), said(ME, day(1), "03:00", "06:00", "busy"), said(ME, day(1), "08:00", "12:00", "busy")] });
    expect(p.busy.map(at)).toEqual(["1 8-12"]);
  });
});

describe("two phones", () => {
  it("make the same picture of the same week", () => {
    const mine = { availability: [said(ME, day(0), "22:00", "06:00", "busy"), ...[1, 2, 3].map((d) => said("ana", day(d), "07:15", "15:30", "busy")), ...both(day(4), "15:00", "23:00")], events: [plan("Pizza", day(4), "18:00", "20:00", { rsvp: { me: "going" } }), plan("No", day(5), "18:00", "20:00", { rsvp: { me: "no" } })] };
    const swap = (id: string) => (id === ME ? "alex" : id === "ana" ? ME : id);
    const hers: Space = { ...couple, members: [{ id: ME, name: "Ana" }, { id: "alex", name: "Alex", account: true }] };
    const p = of(mine);
    expect(of({ availability: mine.availability.map((a) => ({ ...a, memberId: swap(a.memberId) })), events: mine.events.map((e) => ({ ...e, rsvp: Object.fromEntries(Object.entries(e.rsvp ?? {}).map(([id, a]) => [swap(id), a])) })) }, { space: hers })).toEqual(p);
    expect(p).toMatchObject({ freeDays: [4], shifts: [{ kind: "day", count: 3 }, { kind: "night", count: 1 }] });
    expect(p.plans.map((x) => x.title)).toEqual(["Pizza"]);
  });
  it("also where one of a group said no: it is a plan of the space, and no time of all of us", () => {
    const crew = (me: string, ...rest: string[]): Space => ({ ...couple, kind: "friends", members: [{ id: ME, name: me }, ...rest.map((id) => ({ id, name: id, account: true }))] });
    const free = (id: string) => said(id, day(4), "17:00", "23:00", "free");
    const theirs = (rsvp: CalEvent["rsvp"]) => plan("Theirs", day(4), "18:00", "20:00", { rsvp });
    const goes = of({ availability: [free(ME), free("ana"), free("sam")], events: [theirs({ sam: "no" })] }, { space: crew("Alex", "ana", "sam") });
    const not = of({ availability: [free("alex"), free("ana"), free(ME)], events: [theirs({ [ME]: "no" })] }, { space: crew("Sam", "alex", "ana") });
    expect(goes.free.map(at)).toEqual(["4 17-18", "4 20-23"]);
    expect(goes.plans.map((p) => p.title)).toEqual(["Theirs"]);
    expect(not).toEqual(goes);
  });
});

describe("a plan before the day begins on the paper", () => {
  it("early on Monday stands on that Monday, and a night that began on Sunday stays in Sunday's week", () => {
    const early = plan("Flight", day(0), "03:30", "05:30"), late = plan("Party", day(-1), "22:00", "02:00");
    expect(of({ events: [early] })).toMatchObject({ isEmpty: false, plans: [{ title: "Flight", col: 0, last: 0 }] });
    expect(of({ events: [late] }).plans).toEqual([]);
    expect(of({ events: [early] }, { week: day(-7) }).plans).toEqual([]);
  });
});

describe("who counts", () => {
  it("somebody who deleted their account is nowhere on it", () => {
    const left: Space = { ...couple, members: [...couple.members, { id: "gone", name: "Former member" }] };
    const p = of({ availability: [...both(day(2), "18:00", "22:00"), said("gone", day(2), "19:00", "07:00", "busy")] }, { space: left });
    expect(p.free.map(at)).toEqual(["2 18-22"]);
    expect(p.busy).toEqual([]);
    expect(p.shifts).toEqual([]);
  });
  it("hours that are all somebody else's aren't mine to send around; my own are", () => {
    const rota = (id: string) => [0, 1, 2].map((d) => said(id, day(d), "19:00", "07:00", "busy"));
    const events = [plan("Pizza", day(5), "18:00", "20:00")];
    expect(of({ availability: rota("ana") })).toMatchObject({ busy: [], shifts: [], isEmpty: true, silent: [ME] });
    expect(of({ availability: rota("ana"), events })).toMatchObject({ busy: [], shifts: [], isEmpty: false });
    expect(of({ availability: rota(ME) })).toMatchObject({ shifts: [{ kind: "night", count: 3 }], isEmpty: false });
    // When I'm free says nothing of my hours: what is busy would still be all hers.
    expect(of({ availability: [...rota("ana"), said(ME, day(5), "10:00", "12:00", "free")] })).toMatchObject({ busy: [], shifts: [] });
    expect(of({ availability: [...rota("ana"), said(ME, day(5), "10:00", "12:00", "busy")] }).shifts).toEqual([{ kind: "night", count: 3 }]);
  });
  it("a shift that is over before Monday's paper begins is the week before's: no word for hours that aren't drawn", () => {
    const nights = (id: string) => [-3, -2, -1, 0].map((d) => said(id, day(d), "00:00", "06:00", "busy"));
    expect(of({ availability: [...nights("ana"), ...both(day(4), "18:00", "22:00")] })).toMatchObject({ busy: [], shifts: [] });
    expect(of({ availability: [...nights(ME), ...both(day(4), "18:00", "22:00")] })).toMatchObject({ busy: [], shifts: [] });
    expect(of({ availability: [...nights(ME), said(ME, day(1), "00:00", "06:00", "busy")] }).shifts).toEqual([{ kind: "night", count: 1 }]);
    // Sleep on every night is still sleep.
    expect(of({ availability: [0, 1, 2, 3, 4, 5, 6].map((d) => said(ME, day(d), "00:00", "06:00", "busy")) }).shifts).toEqual([]);
  });
  it("somebody without a word on the week is told to me, not on the picture", () => {
    expect(of({ availability: [said(ME, day(2), "18:00", "22:00", "free"), said("ana", day(9), "18:00", "22:00", "free")] }).silent).toEqual(["ana"]);
    expect(of({ availability: both(day(2), "18:00", "22:00") }).silent).toEqual([]);
  });
});

describe("a week with nothing on it", () => {
  it("is empty, also when all there is is one person's free time", () => {
    expect(of({}).isEmpty).toBe(true);
    expect(of({ availability: [said(ME, day(2), "18:00", "22:00", "free")] }).isEmpty).toBe(true);
    expect(of({ events: [plan("Pizza", day(2), "18:00", "20:00")] }).isEmpty).toBe(false);
    expect(of({ availability: [said(ME, day(2), "10:00", "12:00", "busy")] }).isEmpty).toBe(false);
  });
});

describe("over a clock change", () => {
  it("hours stand where the clock on the wall has them", () => {
    process.env.TZ = "Europe/Prague";
    for (const sunday of ["2027-03-28", "2027-10-31"]) {
      const sat = addDays(sunday, -1), week = addDays(sunday, -6);
      const p = of({ availability: [said(ME, sat, "22:00", "06:00", "busy"), ...both(sunday, "16:00", "22:00")] }, { week });
      expect(p.busy.map(at)).toEqual(["5 22-30"]);
      expect(p.free.map(at)).toEqual(["6 16-22"]);
      expect(p.shifts).toEqual([{ kind: "night", count: 1 }]);
    }
  });
});

describe("whose week there is to share", () => {
  const mine: Space = { ...couple, id: "me", kind: "personal", members: [{ id: ME, name: "Alex" }] };
  const trip: Space = { ...couple, id: "trip", kind: "travel" };
  const alone: Space = { ...couple, id: "alone", members: [{ id: ME, name: "Alex" }] };
  const left: Space = { ...couple, id: "left", members: [{ id: ME, name: "Alex" }, { id: "gone", name: "Former member" }] };
  const names = (activeSpaceId: string | null) => pictureSpaces({ spaces: [mine, couple, trip, alone, left], activeSpaceId }).map((x) => x.id);
  it("every space with somebody else in it, or the one in view", () => {
    expect(names(null)).toEqual(["home", "trip"]);
    expect(names("trip")).toEqual(["trip"]);
  });
  it("none in a space of my own, one nobody has joined and one everybody has left", () => {
    for (const id of ["me", "alone", "left"]) expect(names(id)).toEqual([]);
  });
});

describe("is there something ahead in it", () => {
  const evening = { availability: both(day(2), "18:00", "22:00") }, pizza = { events: [plan("Pizza", day(2), "18:00", "20:00")] };
  it("free time or a plan that is still to come", () => {
    expect(isAhead(of({}))).toBe(false);
    for (const x of [evening, pizza]) {
      expect(isAhead(of(x))).toBe(true);
      expect(isAhead(of(x, { now: atLocal(day(1), "12:00") }))).toBe(true);
      expect(isAhead(of(x, { now: atLocal(day(4), "12:00") }))).toBe(false);
    }
  });
});
