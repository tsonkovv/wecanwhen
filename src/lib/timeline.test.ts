// WCW-062: day timeline. Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { hhmmFromMs, intervalFrom } from "./dates";
import { dayTimeline, gapsTogether, timelineUnlocked, todayHours, trackBounds, whyFree } from "./timeline";
import { emptyState, type AvailabilityEntry, type Space, type State } from "./store";

const space: Space = { id: "s", name: "Gym buddies", kind: "friends", members: [{ id: "me", name: "You" }, { id: "b", name: "B" }], createdAt: 0, owner: "me" };
let n = 0;
const e = (memberId: string, day: string, from: string, to: string, status: "free" | "busy"): AvailabilityEntry => ({ id: `e${++n}`, spaceId: "s", memberId, status, ...intervalFrom(day, from, to) });
const state = (availability: AvailabilityEntry[]): State => ({ ...emptyState(), spaces: [space], availability });
const hm = (g: { start: number; end: number }) => `${hhmmFromMs(g.start)}-${hhmmFromMs(g.end)}`;
const PAST = 0;

describe("day timeline", () => {
  it("finds the hour both are free between a night shift and an evening plan", () => {
    const s = state([
      e("me", "2027-05-16", "22:00", "06:00", "busy"), // night ends Monday morning
      e("me", "2027-05-17", "14:00", "22:00", "free"),
      e("b", "2027-05-17", "09:00", "17:00", "busy"),
      e("b", "2027-05-17", "17:00", "23:00", "free"),
    ]);
    expect(gapsTogether(s, space, "2027-05-17", 60 * 60_000, PAST).map(hm)).toEqual(["17:00-22:00"]);
    expect(gapsTogether(s, space, "2027-05-17", 6 * 60 * 60_000, PAST)).toEqual([]);
  });

  it("rows show busy over free, unknown where nothing was said, and a night shift whole", () => {
    const s = state([e("me", "2027-05-17", "22:00", "06:00", "busy"), e("me", "2027-05-17", "08:00", "22:00", "free"), e("me", "2027-05-17", "12:00", "13:00", "busy")]);
    const row = dayTimeline(s, space, "2027-05-17").rows[0].segs.map((g) => `${g.state} ${hm(g)}`);
    expect(row).toEqual(["unknown 06:00-08:00", "free 08:00-12:00", "busy 12:00-13:00", "free 13:00-22:00", "busy 22:00-06:00"]);
  });

  it("a clock-change day is 23 or 25 hours long on the track", () => {
    const spring = trackBounds("2027-03-27");
    expect((spring.end - spring.start) / 3_600_000).toBe(23);
    const autumn = trackBounds("2027-10-30");
    expect((autumn.end - autumn.start) / 3_600_000).toBe(25);
  });

  it("never suggests time already gone", () => {
    const s = state([e("me", "2027-05-17", "08:00", "22:00", "free"), e("b", "2027-05-17", "08:00", "22:00", "free")]);
    const now = intervalFrom("2027-05-17", "20:30", "20:31").start;
    expect(gapsTogether(s, space, "2027-05-17", 60 * 60_000, now).map(hm)).toEqual(["20:30-22:00"]);
  });

  it("says why a gap works: each person's own free hours around it, you first (WCW-252)", () => {
    const s = state([
      e("b", "2027-05-17", "14:00", "20:00", "free"),
      e("me", "2027-05-17", "08:00", "16:00", "busy"),
      e("me", "2027-05-17", "17:00", "23:00", "free"),
      e("me", "2027-05-17", "22:00", "23:00", "busy"),
    ]);
    const [gap] = gapsTogether(s, space, "2027-05-17", 60 * 60_000, PAST);
    expect(hm(gap)).toBe("17:00-20:00");
    expect(whyFree(s, space, "2027-05-17", gap).map((r) => `${r.memberId} ${hm(r)}`)).toEqual(["me 17:00-22:00", "b 14:00-20:00"]);
  });

  it("carries what a stretch is, where it was named, and splits where the name changes", () => {
    const s = state([
      { ...e("me", "2027-05-17", "09:00", "17:00", "busy"), label: "Early" },
      { ...e("me", "2027-05-17", "17:00", "19:00", "busy"), label: "Gym" },
      e("me", "2027-05-17", "19:00", "21:00", "busy"),
    ]);
    const segs = dayTimeline(s, space, "2027-05-17").rows[0].segs.filter((g) => g.state === "busy");
    expect(segs.map((g) => [hm(g), g.label])).toEqual([["09:00-17:00", "Early"], ["17:00-19:00", "Gym"], ["19:00-21:00", undefined]]);
  });

  it("is Pro-only unless the space has Pro or it's a preview build", () => {
    expect(timelineUnlocked("s", () => false, false)).toBe(false);
    expect(timelineUnlocked("s", (id) => id === "s", false)).toBe(true);
    expect(timelineUnlocked("s", () => false, true)).toBe(true);
  });
});

describe("today by hour (WCW-066)", () => {
  const ev = (id: string, from: string, to: string, allDay = false) => ({ id, spaceId: "s", title: id, allDay, ...intervalFrom("2027-05-17", from, to) });
  it("stacks overlapping plans, lists all-day ones apart, and puts you first", () => {
    const s: State = { ...state([e("b", "2027-05-17", "09:00", "17:00", "busy")]), events: [ev("Gym", "07:00", "08:30"), ev("Coffee", "08:00", "09:00"), ev("Dinner", "19:00", "21:00"), ev("Holiday", "00:00", "00:00", true)] };
    const h = todayHours(s, "2027-05-17", PAST);
    expect(h.plans.map((p) => `${p.id}@${p.lane}`)).toEqual(["Gym@0", "Coffee@1", "Dinner@0"]);
    expect(h.lanes).toBe(2);
    expect(h.allDay).toEqual(["Holiday"]);
    expect(h.space?.id).toBe("s");
    expect(h.rows.map((r) => r.memberId)).toEqual(["me", "b"]);
    expect(h.rows[1].segs.find((g) => g.state === "busy")).toBeTruthy();
  });
  it("with no shared space it is just your own marked time", () => {
    const solo: State = { ...emptyState(), availability: [e("me", "2027-05-17", "10:00", "12:00", "free")] };
    const h = todayHours(solo, "2027-05-17", PAST);
    expect(h.space).toBeNull();
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0].segs.some((g) => g.state === "free")).toBe(true);
  });
});
