import { describe, expect, it } from "vitest";
import { atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { bestSlot, freeSlots, mineThen, type Wish } from "./bestSlot";
import { emptyState, type AvailabilityEntry, type CalEvent, type Space, type State } from "./store";

const HOME = "home", H = 3_600_000;
const space: Space = { id: HOME, name: "Home", kind: "couple", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: "tom", name: "Tom", account: true }] };
const NOW = atLocal("2026-12-30", "10:00"); // a Wednesday
let n = 0;
const said = (memberId: string, day: string, from: string, to: string, status: "free" | "busy" = "free"): AvailabilityEntry => {
  const start = atLocal(day, from), end = to > from ? atLocal(day, to) : atLocal(isoFromMs(atLocal(day, "12:00") + 24 * H), to);
  return { id: `a${n++}`, spaceId: HOME, memberId, start, end, status };
};
const both = (day: string, from: string, to: string) => [said("me", day, from, to), said("tom", day, from, to)];
const plan = (day: string, from: string, to: string): CalEvent => ({ id: `e${n++}`, spaceId: HOME, title: "Cinema", start: atLocal(day, from), end: atLocal(day, to), allDay: false });
const state = (availability: AvailabilityEntry[] = [], events: CalEvent[] = [], sp: Space = space): State => ({ ...emptyState(), spaces: [sp], availability, events });
const best = (s: State, wish: Wish) => bestSlot(s, s.spaces[0], wish, NOW);
const at = (x: { start: number; end: number } | undefined) => (x ? `${isoFromMs(x.start)} ${hhmmFromMs(x.start)}-${hhmmFromMs(x.end)}` : "none");

describe("the best shared time for a typed plan (WCW-259)", () => {
  it("a day: the evening hours both have free", () => {
    const r = best(state(both("2027-01-01", "09:00", "23:00")), { date: "2027-01-01" });
    expect([at(r.slot), r.slot.kind]).toEqual(["2027-01-01 18:00-20:00", "confirmed"]);
  });

  it("the usual hours of what it is, moved into the time they share", () => {
    const usual = { from: "20:00", to: "22:30" };
    expect(at(best(state(both("2027-01-01", "09:00", "23:00")), { date: "2027-01-01", usual }).slot)).toBe("2027-01-01 20:00-22:30");
    expect(at(best(state(both("2027-01-01", "16:00", "21:00")), { date: "2027-01-01", usual }).slot)).toBe("2027-01-01 18:30-21:00");
  });

  it("a weekend: the first of its days they share, not another day", () => {
    const s = state([...both("2027-01-03", "10:00", "22:00"), ...both("2027-01-05", "10:00", "22:00")]);
    expect(at(best(s, { date: "2027-01-02", within: 2 }).slot)).toBe("2027-01-03 18:00-20:00");
  });

  it("keeps a typed hour, says whose hours it lies in, and offers the nearest time they share", () => {
    const s = state([...both("2027-01-01", "19:00", "23:00"), said("tom", "2027-01-01", "09:00", "18:30", "busy")]);
    const r = best(s, { date: "2027-01-01", from: "18:00" });
    expect(r.slot).toMatchObject({ kind: "busy", busy: ["tom"] });
    expect([at(r.slot), at(r.other)]).toEqual(["2027-01-01 18:00-20:00", "2027-01-01 19:00-21:00"]);
  });

  it("a plan already there counts as taken, and is named", () => {
    const r = best(state(both("2027-01-01", "09:00", "23:00"), [plan("2027-01-01", "17:00", "19:00")]), { date: "2027-01-01", from: "18:00", to: "20:00" });
    expect(r.slot).toMatchObject({ kind: "busy", busy: [], over: ["Cinema"] });
    expect(at(r.other)).toBe("2027-01-01 19:00-21:00");
  });

  it("only one has said they are free: possible, and it names who hasn't", () => {
    const r = best(state([said("me", "2027-01-01", "09:00", "23:00")]), { date: "2027-01-01" });
    expect([at(r.slot), r.slot.kind, r.slot.missing]).toEqual(["2027-01-01 18:00-20:00", "possible", ["tom"]]);
  });

  it("nobody has said anything: the usual evening, never called free", () => {
    const r = best(state(), { date: "2027-01-01" });
    expect([at(r.slot), r.slot.kind, at(r.other)]).toEqual(["2027-01-01 18:00-20:00", "unmarked", "none"]);
  });

  it("offers a shared time on another day when that day has none", () => {
    const r = best(state([...both("2027-01-03", "17:00", "22:00"), said("tom", "2027-01-01", "06:00", "23:00", "busy")]), { date: "2027-01-01" });
    expect(r.slot.kind).toBe("busy");
    expect(at(r.other)).toBe("2027-01-03 18:00-20:00");
  });

  it("alone in a space there is nobody to agree with", () => {
    const alone = { ...space, kind: "personal" as const, members: [space.members[0]] };
    expect(best(state([], [], alone), { date: "2027-01-01" }).slot.kind).toBe("solo");
  });

  it("never in the past: today's evening is over, so the next full hour", () => {
    const late = atLocal("2026-12-30", "21:10");
    expect(at(bestSlot(state(), space, { date: "2026-12-30" }, late).slot)).toBe("2026-12-30 22:00-23:59");
  });

  it("no day typed: looks through the next two weeks", () => {
    const s = state(both("2027-01-06", "17:00", "22:00"));
    expect(at(best(s, { date: "2026-12-30", within: 14 }).slot)).toBe("2027-01-06 18:00-20:00");
  });

  it("the sleep after a night shift is not free", () => {
    const s = state([said("tom", "2026-12-31", "22:00", "06:00", "busy"), ...both("2027-01-01", "06:00", "15:00")]);
    const r = best(s, { date: "2027-01-01", from: "10:30", to: "12:30" });
    expect(r.slot.kind).toBe("busy");
    expect(r.slot.busy).toEqual(["tom"]);
    expect(at(r.other)).toBe("2027-01-01 13:00-15:00");
  });
});

describe("other times to choose from", () => {
  it("up to three, one a day, near the plan's own hour, without the time it has", () => {
    const s = state(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"].flatMap((d) => both(d, "08:00", "23:00")), [plan("2027-01-01", "18:00", "20:00")]);
    const own = s.events[0];
    const r = freeSlots(s, space, { near: own, now: NOW, exceptId: own.id });
    expect(r.map(at)).toEqual(["2027-01-02 18:00-20:00", "2027-01-03 18:00-20:00", "2027-01-04 18:00-20:00"]);
  });
  it("none when they share nothing", () => expect(freeSlots(state(), space, { near: { start: NOW, end: NOW + H }, now: NOW })).toEqual([]));
});

describe("whether I am free for a plan I am asked about (WCW-259)", () => {
  const dinner = plan("2027-01-01", "19:00", "21:00");
  const mine = (availability: AvailabilityEntry[], events: CalEvent[] = []) => { const s = state(availability, [dinner, ...events]); return mineThen(s, s.spaces[0], dinner, dinner.id); };
  it("says free only when I have said so, whatever the others said", () => {
    expect(mine([said("me", "2027-01-01", "17:00", "23:00")])).toEqual({ is: "free" });
    expect(mine([said("tom", "2027-01-01", "17:00", "23:00")])).toBeUndefined();
    expect(mine([said("me", "2027-01-01", "17:00", "20:00")])).toBeUndefined();
  });
  it("says busy, and which plan is there, never the one I am asked about", () => {
    expect(mine([said("me", "2027-01-01", "20:00", "23:00", "busy")])).toEqual({ is: "busy" });
    expect(mine([said("tom", "2027-01-01", "20:00", "23:00", "busy")])).toBeUndefined();
    expect(mine([], [plan("2027-01-01", "20:30", "22:00")])).toEqual({ is: "plan", title: "Cinema" });
  });
});
