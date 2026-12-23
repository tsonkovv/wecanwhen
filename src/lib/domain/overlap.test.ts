import { describe, expect, it } from "vitest";
import { overlapOf } from "./overlap";
import type { ParticipantAvailability } from "./availability";

const H = 3_600_000;
const who = (participantId: string, ...xs: [number, number, "free" | "busy"][]): ParticipantAvailability =>
  ({ participantId, intervals: xs.map(([a, b, status]) => ({ start: a * H, end: b * H, status })) });

describe("the evening you share, drawn", () => {
  it("shows how far each person's own free time goes past it", () => {
    const o = overlapOf([who("me", [17, 23, "free"]), who("sam", [16, 21, "free"])], 17 * H, 21 * H);
    expect([o.from / H, o.to / H]).toEqual([16, 23]);
    expect(o.lanes.map((l) => [l.id, l.from / H, l.to / H])).toEqual([["me", 17, 23], ["sam", 16, 21]]);
    expect(o.lanes.every((l) => !l.before && !l.after)).toBe(true);
  });
  it("joins free times that touch, and stops where someone is busy", () => {
    const o = overlapOf([who("me", [17, 19, "free"], [19, 22, "free"], [21.5, 23, "busy"]), who("sam", [17, 21, "free"])], 17 * H, 21 * H);
    expect(o.lanes[0].to / H).toBe(21.5);
  });
  it("doesn't let a whole free day squeeze the shared time", () => {
    const o = overlapOf([who("me", [0, 24, "free"]), who("sam", [18, 20, "free"])], 18 * H, 20 * H);
    expect([o.from / H, o.to / H]).toEqual([16, 22]);
    expect(o.lanes[0]).toMatchObject({ before: true, after: true, free: [0, 24 * H] });
    expect((20 - 18) / ((o.to - o.from) / H)).toBeGreaterThanOrEqual(1 / 3);
  });
  it("is just the shared time when everyone is free for exactly that", () => {
    const o = overlapOf([who("me", [18, 20, "free"]), who("sam", [18, 20, "free"])], 18 * H, 20 * H);
    expect([o.from / H, o.to / H]).toEqual([18, 20]);
  });
});
