// DST and overnight fixtures for Find time (WCW-007). Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { afterEach, describe, expect, it, vi } from "vitest";
import { todayISO, addDays, atLocal, clockFormat, dayBounds, endsTooEarly, fmtMonth, fmtRange, fmtTime, intervalFrom, isoFromMs, dayInside, dayPicked, fmtDayTime, hhmmFromMs, isPastNight, movedPlan } from "./dates";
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

describe("times that do not exist on the spring-forward day (QA-05)", () => {
  it("a 1-hour entry inside the skipped hour is empty, never 24 hours", () => {
    for (const [from, to] of [["02:00", "03:00"], ["02:30", "03:30"], ["02:15", "02:45"]]) {
      const { start, end } = intervalFrom(SPRING, from, to);
      expect(end).toBeGreaterThanOrEqual(start);
      expect(end - start).toBeLessThanOrEqual(H);
      expect(isoFromMs(end)).toBe(SPRING);
    }
  });

  it("02:30–03:30 keeps the real half hour after the jump (03:00–03:30)", () => {
    const { start, end } = intervalFrom(SPRING, "02:30", "03:30");
    expect(hhmmFromMs(start)).toBe("03:00");
    expect(hhmmFromMs(end)).toBe("03:30");
    expect(end - start).toBe(H / 2);
  });

  it("02:00–03:00 has no real time at all on that day", () => {
    const { start, end } = intervalFrom(SPRING, "02:00", "03:00");
    expect(end - start).toBe(0);
  });

  it("an entry ending inside the skipped hour stops at the jump", () => {
    const { start, end } = intervalFrom(SPRING, "01:00", "02:30");
    expect(hhmmFromMs(start)).toBe("01:00");
    expect(hhmmFromMs(end)).toBe("03:00");
    expect(end - start).toBe(H);
  });

  it("a skipped wall-clock time resolves to the first real instant after the jump", () => {
    expect(hhmmFromMs(atLocal(SPRING, "02:30"))).toBe("03:00");
    expect(atLocal(SPRING, "02:00")).toBe(atLocal(SPRING, "03:00"));
    // Existing times are unchanged.
    expect(hhmmFromMs(atLocal(SPRING, "01:59"))).toBe("01:59");
    expect(hhmmFromMs(atLocal(SPRING, "03:01"))).toBe("03:01");
  });

  it("overnight is decided by the wall clock: 23:00–02:30 still runs into the next day", () => {
    const { start, end } = intervalFrom("2027-03-27", "23:00", "02:30");
    expect(isoFromMs(end)).toBe(SPRING);
    expect(hhmmFromMs(end)).toBe("03:00");
    expect(end - start).toBe(3 * H);
  });

  it("free in the skipped hour is refused, never saved as a whole day", async () => {
    const { actions, ActionError } = await import("./store");
    const iv = intervalFrom(SPRING, "02:00", "03:00");
    expect(() => actions.addAvailability({ spaceId: "s", memberId: "m", status: "free", ...iv })).toThrow(ActionError);
  });

  it("autumn: 01:00–02:30 on fall-back day is not treated as overnight", () => {
    const { start, end } = intervalFrom(AUTUMN, "01:00", "02:30");
    expect(isoFromMs(end)).toBe(AUTUMN);
    expect(end - start).toBe(1.5 * H);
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

describe("dayPart", () => {
  it("keeps it evening until 4 AM, then morning, afternoon, evening", async () => {
    const { dayPart } = await import("./dates");
    expect([0, 3, 4, 11, 12, 17, 18, 23].map(dayPart)).toEqual(["evening", "evening", "morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
  });
});

// Muse audit 2026-12-19: Today read "Sun 20 Dec" on Sat 19 Dec. Not reproduced: the
// day is the phone's own calendar day; in Prague it is Saturday until local midnight.
describe("today in Prague (funnel brief P0.1)", () => {
  afterEach(() => vi.useRealTimers());
  it.each([
    ["2026-12-19T16:30:00Z", "2026-12-19"], // 17:30 Prague, the audit time
    ["2026-12-19T22:59:00Z", "2026-12-19"], // 23:59 Prague
    ["2026-12-19T23:00:00Z", "2026-12-20"], // 00:00 Prague
    ["2027-03-27T22:30:00Z", "2027-03-27"], // 23:30 the night before clocks go forward
  ])("%s is %s", (at, day) => {
    vi.useFakeTimers({ now: new Date(at) });
    expect(todayISO()).toBe(day);
  });
});

describe("a month's name on top of a calendar (WCW-226)", () => {
  it("is the month and the year, without the “y.” that Bulgarian and Ukrainian add in running text", () => {
    expect(["en-GB", "cs", "pl", "uk", "bg"].map((l) => fmtMonth("2026-12", l))).toEqual(["December 2026", "prosinec 2026", "grudzień 2026", "грудень 2026", "декември 2026"]);
  });
});

describe("a saved plan over midnight, changed in its form (WCW-251)", () => {
  const plan = (from: string, to: string) => ({ start: new Date(from).getTime(), end: new Date(to).getTime() });
  const said = (iv?: { start: number; end: number }) => iv && `${isoFromMs(iv.start)} ${hhmmFromMs(iv.start)} ${isoFromMs(iv.end)} ${hhmmFromMs(iv.end)}`;
  it.each([
    ["only renamed", plan("2026-12-29T18:00", "2026-12-30T06:00"), "2026-12-29", "18:00", "06:00", "2026-12-29 18:00 2026-12-30 06:00"],
    ["two nights, only renamed", plan("2026-12-29T18:00", "2026-12-31T18:00"), "2026-12-29", "18:00", "18:00", "2026-12-29 18:00 2026-12-31 18:00"],
    ["a night and a day, only renamed", plan("2026-12-29T18:00", "2026-12-30T20:00"), "2026-12-29", "18:00", "20:00", "2026-12-29 18:00 2026-12-30 20:00"],
    ["two nights, a day later", plan("2026-12-29T18:00", "2026-12-31T12:00"), "2026-12-30", "18:00", "12:00", "2026-12-30 18:00 2027-01-01 12:00"],
    ["starts later", plan("2026-12-29T18:00", "2026-12-30T08:00"), "2026-12-29", "22:00", "08:00", "2026-12-29 22:00 2026-12-30 08:00"],
    ["starts in the morning: 22 hours is nobody's plan", plan("2026-12-29T22:00", "2026-12-30T08:00"), "2026-12-29", "10:00", "08:00", undefined],
    ["another end the same evening", plan("2026-12-29T22:00", "2026-12-30T08:00"), "2026-12-29", "22:00", "23:00", undefined],
    ["ends an hour earlier", plan("2026-12-29T22:00", "2026-12-30T08:00"), "2026-12-29", "22:00", "07:00", "2026-12-29 22:00 2026-12-30 07:00"],
    ["starts an hour earlier", plan("2026-12-29T18:00", "2026-12-30T14:00"), "2026-12-29", "17:00", "14:00", "2026-12-29 17:00 2026-12-30 14:00"],
    ["never a day by moving one end of a night", plan("2026-12-29T18:00", "2026-12-30T17:00"), "2026-12-29", "18:00", "20:00", undefined],
    ["two nights, ends an hour later", plan("2026-12-29T18:00", "2026-12-31T12:00"), "2026-12-29", "18:00", "19:00", "2026-12-29 18:00 2026-12-31 19:00"],
    ["a night and a day, ends an hour later", plan("2026-12-29T18:00", "2026-12-30T20:00"), "2026-12-29", "18:00", "21:00", "2026-12-29 18:00 2026-12-30 21:00"],
    ["one evening", plan("2026-12-29T18:00", "2026-12-29T20:00"), "2026-12-29", "21:00", "20:00", undefined],
    ["over the night the clocks change", plan("2027-03-27T22:00", "2027-03-28T08:00"), "2027-03-27", "22:00", "08:00", "2027-03-27 22:00 2027-03-28 08:00"],
  ] as const)("%s", (_, was, iso, from, to, want) => expect(said(movedPlan(was, iso, from, to))).toBe(want));
});

describe("the day of a start picked for offered hours (WCW-251)", () => {
  const w = (from: string, to: string) => ({ start: new Date(from).getTime(), end: new Date(to).getTime() });
  const eve = w("2026-12-31T18:00", "2027-01-01T06:00");
  it.each([
    ["the evening itself", eve, "20:00", "2026-12-31"],
    ["after midnight", eve, "00:30", "2027-01-01"],
    ["an hour before it", eve, "17:00", "2026-12-31"],
    ["in the morning, when it is over", eve, "07:00", "2026-12-31"],
    ["its last hours", w("2026-12-31T22:00", "2027-01-01T08:00"), "06:00", "2027-01-01"],
    ["an hour before a free day and a half", w("2026-12-31T18:00", "2027-01-02T00:00"), "17:00", "2026-12-31"],
    ["the morning in that day and a half", w("2026-12-31T18:00", "2027-01-02T00:00"), "09:00", "2027-01-01"],
  ] as const)("%s", (_, offered, from, iso) => expect(dayInside(offered, from)).toBe(iso));
  it("an hour of today that is over is tomorrow's, where that is offered (WCW-253)", () => {
    const now = new Date("2026-12-26T15:20").getTime(), running = w("2026-12-26T15:30", "2026-12-27T12:00");
    expect([dayInside(running, "11:00", undefined, now), dayInside(running, "11:00"), dayInside(running, "15:20", undefined, now), dayInside(running, "13:00", undefined, now)]).toEqual(["2026-12-27", "2026-12-26", "2026-12-26", "2026-12-26"]);
  });
  it("two free days, the evening of the first suggested: its morning is offered too, and the night after it", () => {
    const days = w("2026-12-30T06:00", "2027-01-01T00:00"), at = new Date("2026-12-30T18:00").getTime();
    expect([dayInside(days, "10:00", at), dayInside(days, "00:30", at)]).toEqual(["2026-12-30", "2026-12-31"]);
  });
  it("a day that is free from 6:00 to 6:00 ends with the small hours (WCW-253)", () => {
    const day = w("2026-12-30T06:00", "2026-12-31T06:00");
    expect([dayInside(day, "00:30"), dayInside(day, "05:30"), dayInside(day, "06:00"), dayInside(day, "23:00")]).toEqual(["2026-12-31", "2026-12-31", "2026-12-30", "2026-12-30"]);
    expect(dayInside(w("2026-12-30T05:00", "2026-12-30T20:00"), "04:30")).toBe("2026-12-30"); // half an hour earlier, the next night isn't offered
  });
  it("the golden hour on the morning after: it keeps its day, another start is looked for from the evening (WCW-254)", () => {
    const night = w("2026-12-29T18:00", "2026-12-30T12:00"), golden = new Date("2026-12-30T10:00").getTime();
    expect(["10:00", "09:00", "20:00", "23:30", "00:30"].map((from) => dayPicked(night, from, golden))).toEqual(["2026-12-30", "2026-12-30", "2026-12-29", "2026-12-29", "2026-12-30"]);
  });
  it("a little past that morning is the same morning, not the day before", () => {
    const night = w("2027-01-02T20:00", "2027-01-03T10:00"), golden = new Date("2027-01-03T08:00").getTime(), now = new Date("2027-01-02T23:10").getTime();
    expect(["10:30", "12:00", "19:00"].map((from) => dayPicked(night, from, golden, now))).toEqual(["2027-01-03", "2027-01-03", "2027-01-02"]);
    // Offered on its own evening nothing changes: early hours are that day's.
    const evening = w("2027-01-02T17:00", "2027-01-02T22:00");
    expect(dayPicked(evening, "09:00", new Date("2027-01-02T18:00").getTime())).toBe("2027-01-02");
  });
});

describe("when a plan may end (WCW-251)", () => {
  it.each([
    ["18:00", "20:00", false],
    ["20:00", "20:00", true], // was read as a whole day and a night
    ["20:00", "18:00", true],
    ["22:00", "01:00", false], // over midnight
    ["22:00", "06:00", true],
    ["01:00", "00:00", true], // 23 hours: only the start was moved
    ["05:00", "03:00", true],
  ])("%s to %s: too early is %s", (from, to, early) => expect(endsTooEarly(from, to)).toBe(early));
});

describe("a week over New Year, and one clock (WCW-249)", () => {
  it("a range over New Year stays as short as any other: no years", () => {
    expect(fmtRange("2026-12-28", "2027-01-03")).toMatch(/^Dec 28\s*–\s*Jan 3$/);
    expect(fmtRange("2026-12-21", "2026-12-27")).toMatch(/^Dec 21\s*–\s*27$/);
  });
  it("the fields for a time use the clock the times are written in", () => {
    const pm = /PM$/.test(fmtTime(atLocal("2026-12-26", "18:00")));
    expect(clockFormat()).toBe(pm ? "12h" : "24h");
  });
});

describe("a time that runs past the night it starts in (WCW-252)", () => {
  const at = (d: string, h: string) => atLocal(`2027-01-${d}`, h);
  it("is one only with hours after the next 6:00", () => {
    expect([
      isPastNight(at("09", "19:00"), at("10", "02:00")), isPastNight(at("09", "19:00"), at("10", "06:00")), isPastNight(at("09", "01:00"), at("09", "05:00")),
      isPastNight(at("09", "19:00"), at("10", "07:00")), isPastNight(at("09", "01:00"), at("09", "09:00")), isPastNight(at("09", "08:00"), at("11", "06:00")),
    ]).toEqual([false, false, false, true, true, true]);
  });
  it("names the day of the hour, and the date once a weekday could be two", () => {
    expect(fmtDayTime(at("11", "06:00"), at("09", "08:00"))).toMatch(/^Mon\u00a0/);
    expect(fmtDayTime(at("18", "06:00"), at("09", "08:00"))).toMatch(/18/);
  });
});
