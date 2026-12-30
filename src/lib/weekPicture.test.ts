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

    inZone("a plan together stays time together; a to-do somebody has to be at doesn't", () => {
      const availability = both(day(2), "16:00", "22:00");
      expect(of({ availability, events: [plan("Dinner", day(2), "18:00", "20:00")] }).free.map(at)).toEqual(["2 16-22"]);
      const p = of({ availability, tasks: [{ id: "t", spaceId: HOME, title: "Dentist", due: day(2), time: "17:00", mins: 60, assignee: "ana", done: false, createdAt: 0 }] });
      expect(p.free.map(at)).toEqual(["2 16-17", "2 18-22"]);
      expect(p.busy.map(at)).toEqual(["2 17-18"]);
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
  const shifts = (availability: AvailabilityEntry[], o: Parameters<typeof of>[1] = {}) => of({ availability }, o).shifts.map((x) => `${x.kind} ${x.count}`);
  it("are counted over everybody, never whose", () => {
    expect(shifts([said(ME, day(0), "22:00", "06:00", "busy"), said("ana", day(1), "19:00", "07:00", "busy"), said(ME, day(3), "06:00", "14:00", "busy"), said("ana", day(3), "14:00", "22:00", "busy"), said("ana", day(4), "07:00", "19:00", "busy")]))
      .toEqual(["early 1", "day 1", "late 1", "night 2"]);
  });
  it("a night is a long busy stretch across three in the morning, whatever its hours", () => {
    expect(shifts([said("ana", day(1), "20:30", "04:15", "busy")])).toEqual(["night 1"]);
    expect(shifts([said("ana", day(1), "02:00", "05:00", "busy"), said("ana", day(4), "18:00", "18:00", "busy")])).toEqual([]);
  });
  it("other hours are a shift only where they are a common rota's, or the same on two days; a name says nothing", () => {
    expect(shifts([said("ana", day(1), "08:00", "15:30", "busy", { label: "Hospital" }), said(ME, day(2), "10:00", "18:00", "busy")])).toEqual([]);
    expect(shifts([said("ana", day(1), "05:30", "13:30", "busy"), said("ana", day(2), "05:30", "13:30", "busy"), said(ME, day(1), "18:00", "19:00", "busy"), said(ME, day(3), "18:00", "19:00", "busy")])).toEqual(["early 2"]);
    expect(shifts([said("ana", day(1), "05:30", "13:30", "busy"), said(ME, day(2), "05:30", "13:30", "busy")])).toEqual([]); // two people, once each
  });
  it("a name nobody has joined for can be a child at school: only the hours of a common rota count there", () => {
    const family: Space = { ...couple, members: [{ id: ME, name: "Alex" }, { id: "ella", name: "Ella" }] };
    expect(shifts([0, 1, 2, 3, 4].map((d) => said("ella", day(d), "08:00", "14:00", "busy")), { space: family })).toEqual([]);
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
  it("that began before the week and go on stand on its first day", () => {
    expect(plans([plan("Croatia", day(-3), "00:00", "00:00", { allDay: true, end: atLocal(day(2), "00:00") }), plan("Over", day(-3), "00:00", "00:00", { allDay: true, end: atLocal(day(0), "00:00") }), plan("Sunday night", day(-1), "20:00", "02:00")])).toEqual(["0 Croatia"]);
  });
  it("I said no to, or that nobody else comes to, aren't ours", () => {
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
  it("of a week that is over are those it had", () => {
    expect(of({ availability: evening(2) }, { now: atLocal(day(9), "12:00") })).toMatchObject({ freeDays: [2], over: 0 });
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
    const mine = { availability: [said(ME, day(0), "22:00", "06:00", "busy"), said("ana", day(1), "07:15", "15:30", "busy"), said("ana", day(2), "07:15", "15:30", "busy"), ...both(day(4), "17:00", "23:00")], events: [plan("Pizza", day(4), "18:00", "20:00", { rsvp: { me: "going" } }), plan("No", day(5), "18:00", "20:00", { rsvp: { me: "no" } })] };
    const swap = (id: string) => (id === ME ? "alex" : id === "ana" ? ME : id);
    const hers: Space = { ...couple, members: [{ id: ME, name: "Ana" }, { id: "alex", name: "Alex", account: true }] };
    const p = of(mine);
    expect(of({ availability: mine.availability.map((a) => ({ ...a, memberId: swap(a.memberId) })), events: mine.events.map((e) => ({ ...e, rsvp: Object.fromEntries(Object.entries(e.rsvp ?? {}).map(([id, a]) => [swap(id), a])) })) }, { space: hers })).toEqual(p);
    expect(p).toMatchObject({ freeDays: [4], shifts: [{ kind: "day", count: 2 }, { kind: "night", count: 1 }] });
    expect(p.plans.map((x) => x.title)).toEqual(["Pizza"]);
  });
  it("in a group a plan I said no to is time the others don't have", () => {
    const crew: Space = { ...couple, kind: "friends", members: [...couple.members, { id: "sam", name: "Sam", account: true }] };
    const p = of({ availability: [...both(day(4), "17:00", "23:00"), said("sam", day(4), "17:00", "23:00", "free")], events: [plan("Theirs", day(4), "18:00", "20:00", { rsvp: { me: "no" } })] }, { space: crew });
    expect(p.free.map(at)).toEqual(["4 17-18", "4 20-23"]);
    expect(p.plans).toEqual([]);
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
