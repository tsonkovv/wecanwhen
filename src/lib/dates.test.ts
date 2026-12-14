// DST and overnight fixtures for Find time (WCW-007). Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { addDays, atLocal, dayBounds, intervalFrom, isoFromMs, hhmmFromMs } from "./dates";
import { findCandidateWindows } from "./domain/availability";

const H = 3_600_000;
// Europe/Prague 2027: clocks go forward 28 March (02:00 → 03:00), back 31 October (03:00 → 02:00).
const SPRING = "2027-03-28";
const AUTUMN = "2027-10-31";

describe("local day bounds across DST", () => {
  it("guards the fixture: this file runs in Europe/Prague", () => {
    expect(new Date(Date.UTC(2027, 0, 15, 12)).getTimezoneOffset()).toBe(-60);
    expect(new Date(Date.UTC(2027, 6, 15, 12)).getTimezoneOffset()).toBe(-120);
  });

  it("spring-forward day is 23 hours, autumn day is 25, ordinary day 24", () => {
    const len = (iso: string) => {
      const b = dayBounds(iso);
      return (b.rangeEnd - b.rangeStart) / H;
    };
    expect(len(SPRING)).toBe(23);
    expect(len(AUTUMN)).toBe(25);
    expect(len("2027-05-12")).toBe(24);
  });

  it("addDays moves by calendar days, not 24 h, across DST", () => {
    expect(addDays("2027-03-27", 1)).toBe(SPRING);
    expect(addDays(SPRING, 1)).toBe("2027-03-29");
    expect(addDays("2027-10-30", 2)).toBe("2027-11-01");
    expect(isoFromMs(atLocal(addDays(SPRING, 1), "00:00"))).toBe("2027-03-29");
  });
});

describe("overnight intervals", () => {
  it("an end time at or before the start runs into the next day", () => {
    const { start, end } = intervalFrom("2027-05-12", "22:00", "06:00");
    expect(end - start).toBe(8 * H);
    expect(isoFromMs(end)).toBe("2027-05-13");
    expect(hhmmFromMs(end)).toBe("06:00");
  });

  it("night shift over spring-forward lasts 7 real hours", () => {
    const { start, end } = intervalFrom("2027-03-27", "22:00", "06:00");
    expect(end - start).toBe(7 * H);
  });

  it("night shift over autumn fall-back lasts 9 real hours", () => {
    const { start, end } = intervalFrom("2027-10-30", "22:00", "06:00");
    expect(end - start).toBe(9 * H);
  });
});

describe("Find time across DST and midnight", () => {
  it("two people free all of the spring-forward day overlap for exactly 23 hours", () => {
    const day = dayBounds(SPRING);
    const free = { start: day.rangeStart, end: day.rangeEnd, status: "free" as const };
    const res = findCandidateWindows(
      [
        { participantId: "alex", intervals: [free] },
        { participantId: "jamie", intervals: [free] },
      ],
      { ...day, minDurationMs: H },
    );
    expect(res).toEqual([{ start: day.rangeStart, end: day.rangeEnd, kind: "confirmed", unknownParticipants: [] }]);
    expect((res[0].end - res[0].start) / H).toBe(23);
  });

  it("a night shift over midnight blocks the early hours of the next day", () => {
    const night = intervalFrom("2027-05-12", "22:00", "06:00");
    const nextDay = dayBounds("2027-05-13");
    const res = findCandidateWindows(
      [
        {
          participantId: "alex",
          intervals: [
            { ...night, status: "busy" },
            { ...intervalFrom("2027-05-13", "06:00", "23:00"), status: "free" },
          ],
        },
        { participantId: "jamie", intervals: [{ start: nextDay.rangeStart, end: nextDay.rangeEnd, status: "free" }] },
      ],
      { ...nextDay, minDurationMs: H },
    );
    const confirmed = res.filter((w) => w.kind === "confirmed");
    expect(confirmed).toHaveLength(1);
    expect(hhmmFromMs(confirmed[0].start)).toBe("06:00");
    expect(hhmmFromMs(confirmed[0].end)).toBe("23:00");
    // 00:00–06:00 must never be offered: alex is busy then.
    expect(res.some((w) => w.start < atLocal("2027-05-13", "06:00"))).toBe(false);
  });

  it("evening overlap on the autumn day is measured in real hours", () => {
    // Free 00:00–04:00 local on the fall-back day spans 5 real hours (02:00–03:00 happens twice).
    const res = findCandidateWindows(
      [
        { participantId: "a", intervals: [{ ...intervalFrom(AUTUMN, "00:00", "04:00"), status: "free" }] },
        { participantId: "b", intervals: [{ ...intervalFrom(AUTUMN, "00:00", "04:00"), status: "free" }] },
      ],
      { ...dayBounds(AUTUMN), minDurationMs: 5 * H },
    );
    expect(res).toHaveLength(1);
    expect(res[0].end - res[0].start).toBe(5 * H);
  });
});
