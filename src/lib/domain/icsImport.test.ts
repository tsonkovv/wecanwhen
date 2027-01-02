// WCW-041: busy times from an .ics file. Floating times use the device zone, so pin one with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { IcsImportError, mergeIntervals, parseIcsBusy } from "./icsImport";

const H = 3_600_000;
const utc = (s: string) => Date.parse(s);
const cal = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//EN", ...events, "END:VCALENDAR"].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
// May 2027: no clock change anywhere used here.
const R0 = utc("2027-05-01T00:00:00Z");
const R1 = utc("2027-06-01T00:00:00Z");
const busy = (text: string, a = R0, b = R1) => parseIcsBusy(text, a, b);

describe("parseIcsBusy: single events", () => {
  it("reads UTC, named-zone and floating times, keeping only start and end", () => {
    const r = busy(cal(
      ev("UID:1", "SUMMARY:Dentist (private)", "DTSTART:20270510T080000Z", "DTEND:20270510T090000Z"),
      ev("UID:2", "SUMMARY:Work", "DTSTART;TZID=America/New_York:20270511T090000", "DTEND;TZID=America/New_York:20270511T170000"),
      ev("UID:3", "DTSTART:20270512T180000", "DURATION:PT2H30M"),
    ));
    expect(r.busy).toEqual([
      { start: utc("2027-05-10T08:00:00Z"), end: utc("2027-05-10T09:00:00Z") },
      { start: utc("2027-05-11T13:00:00Z"), end: utc("2027-05-11T21:00:00Z") },
      { start: utc("2027-05-12T16:00:00Z"), end: utc("2027-05-12T18:30:00Z") }, // Prague is UTC+2 in May
    ]);
    expect(r.events).toBe(3);
    expect(JSON.stringify(r)).not.toContain("Dentist");
  });

  it("maps Outlook's Windows zone names and Mozilla-style prefixed TZIDs", () => {
    const r = busy(cal(
      ev("UID:1", "DTSTART;TZID=W. Europe Standard Time:20270510T100000", "DTEND;TZID=W. Europe Standard Time:20270510T110000"),
      ev("UID:2", "DTSTART;TZID=/mozilla.org/20050126_1/Europe/London:20270511T100000", "DTEND;TZID=/mozilla.org/20050126_1/Europe/London:20270511T110000"),
    ));
    expect(r.busy[0].start).toBe(utc("2027-05-10T08:00:00Z"));
    expect(r.busy[1].start).toBe(utc("2027-05-11T09:00:00Z"));
  });

  it("skips all-day, free (transparent) and cancelled events and says how many", () => {
    const r = busy(cal(
      ev("UID:1", "SUMMARY:Birthday", "DTSTART;VALUE=DATE:20270510", "DTEND;VALUE=DATE:20270511"),
      ev("UID:2", "TRANSP:TRANSPARENT", "DTSTART:20270510T080000Z", "DTEND:20270510T090000Z"),
      ev("UID:3", "STATUS:CANCELLED", "DTSTART:20270510T100000Z", "DTEND:20270510T110000Z"),
    ));
    expect(r.busy).toEqual([]);
    expect(r).toMatchObject({ skippedAllDay: 1, skippedFree: 1, events: 0 });
  });

  it("unfolds long lines and ignores alarm properties inside an event", () => {
    const r = busy(cal([
      "BEGIN:VEVENT", "UID:1", "DTSTART:20270510T08", " 0000Z", "DTEND:20270510T090000Z",
      "BEGIN:VALARM", "TRIGGER:-PT15M", "DTSTART:20270101T000000Z", "END:VALARM", "END:VEVENT",
    ].join("\r\n")));
    expect(r.busy).toEqual([{ start: utc("2027-05-10T08:00:00Z"), end: utc("2027-05-10T09:00:00Z") }]);
  });

  it("clips to the range and merges overlaps", () => {
    const r = busy(cal(
      ev("UID:1", "DTSTART:20270430T220000Z", "DTEND:20270501T020000Z"),
      ev("UID:2", "DTSTART:20270510T080000Z", "DTEND:20270510T100000Z"),
      ev("UID:3", "DTSTART:20270510T090000Z", "DTEND:20270510T110000Z"),
      ev("UID:4", "DTSTART:20270601T080000Z", "DTEND:20270601T090000Z"),
    ));
    expect(r.busy).toEqual([
      { start: R0, end: utc("2027-05-01T02:00:00Z") },
      { start: utc("2027-05-10T08:00:00Z"), end: utc("2027-05-10T11:00:00Z") },
    ]);
  });

  it("rejects a file that isn't a calendar", () => {
    expect(() => busy("hello")).toThrow(IcsImportError);
  });
});

describe("parseIcsBusy: repeating events", () => {
  const starts = (text: string, a = R0, b = R1) => busy(text, a, b).busy.map((x) => new Date(x.start).toISOString().slice(0, 16));

  it("weekly on chosen days with COUNT, counted from the first time even before the range", () => {
    // Mon/Wed from 19 April: 6 times = 19, 21, 26, 28 Apr, 3, 5 May.
    expect(starts(cal(ev("UID:1", "DTSTART:20270419T170000Z", "DTEND:20270419T180000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6"))))
      .toEqual(["2027-05-03T17:00", "2027-05-05T17:00"]);
  });

  it("daily with INTERVAL and UNTIL, minus EXDATE and a moved instance", () => {
    const text = cal(
      ev("UID:s", "DTSTART:20270501T060000Z", "DTEND:20270501T070000Z", "RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20270509T060000Z", "EXDATE:20270503T060000Z"),
      ev("UID:s", "RECURRENCE-ID:20270505T060000Z", "DTSTART:20270505T120000Z", "DTEND:20270505T130000Z"),
    );
    expect(starts(text)).toEqual(["2027-05-01T06:00", "2027-05-05T12:00", "2027-05-07T06:00", "2027-05-09T06:00"]);
  });

  it("weekdays-only daily rule", () => {
    expect(starts(cal(ev("UID:1", "DTSTART:20270510T060000Z", "DTEND:20270510T070000Z", "RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR")), R0, utc("2027-05-17T00:00:00Z")))
      .toEqual(["2027-05-10T06:00", "2027-05-11T06:00", "2027-05-12T06:00", "2027-05-13T06:00", "2027-05-14T06:00"]);
  });

  it("monthly by ordinal weekday (last Friday) and by month day (31st skips short months)", () => {
    const a = utc("2027-01-01T00:00:00Z");
    const b = utc("2027-07-01T00:00:00Z");
    expect(starts(cal(ev("UID:1", "DTSTART:20270129T100000Z", "DTEND:20270129T110000Z", "RRULE:FREQ=MONTHLY;BYDAY=-1FR")), a, b).map((s) => s.slice(0, 10)))
      .toEqual(["2027-01-29", "2027-02-26", "2027-03-26", "2027-04-30", "2027-05-28", "2027-06-25"]);
    expect(starts(cal(ev("UID:2", "DTSTART:20270131T100000Z", "DTEND:20270131T110000Z", "RRULE:FREQ=MONTHLY")), a, b).map((s) => s.slice(0, 10)))
      .toEqual(["2027-01-31", "2027-03-31", "2027-05-31"]);
  });

  it("yearly repeats skip 29 February in other years", () => {
    const r = starts(cal(ev("UID:1", "DTSTART:20280229T100000Z", "DTEND:20280229T110000Z", "RRULE:FREQ=YEARLY")), utc("2028-01-01T00:00:00Z"), utc("2033-01-01T00:00:00Z"));
    expect(r.map((s) => s.slice(0, 10))).toEqual(["2028-02-29", "2032-02-29"]);
  });

  it("keeps the wall-clock time across a clock change in the event's zone", () => {
    // Weekly 09:00 Prague from 22 March 2027; clocks go forward 28 March.
    const r = starts(cal(ev("UID:1", "DTSTART;TZID=Europe/Prague:20270322T090000", "DTEND;TZID=Europe/Prague:20270322T100000", "RRULE:FREQ=WEEKLY;COUNT=2")), utc("2027-03-01T00:00:00Z"), utc("2027-04-30T00:00:00Z"));
    expect(r).toEqual(["2027-03-22T08:00", "2027-03-29T07:00"]);
  });

  it("a time repeated when clocks go back is the earlier one (RFC 5545)", () => {
    // 02:30 happens twice in Prague on 25 Oct 2026: first at UTC+2 (00:30Z), then at UTC+1 (01:30Z).
    const r = busy(cal(ev("UID:1", "DTSTART;TZID=Europe/Prague:20261025T023000", "DURATION:PT30M")), utc("2026-10-24T00:00:00Z"), utc("2026-10-26T00:00:00Z"));
    expect(r.busy[0].start).toBe(utc("2026-10-25T00:30:00Z"));
  });

  it("a time the clocks skip moves past the gap", () => {
    // 02:30 doesn't exist in Prague on 28 Mar 2027: it reads as 03:30 CEST (01:30Z).
    const r = busy(cal(ev("UID:1", "DTSTART;TZID=Europe/Prague:20270328T023000", "DURATION:PT30M")), utc("2027-03-27T00:00:00Z"), utc("2027-03-29T00:00:00Z"));
    expect(r.busy[0].start).toBe(utc("2027-03-28T01:30:00Z"));
  });

  it("every other week follows WKST when a Sunday is in BYDAY (RFC 5545 example)", () => {
    const rule = (wkst: string) => starts(cal(ev("UID:1", "DTSTART:20270504T090000Z", "DTEND:20270504T100000Z", `RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=${wkst}`)));
    expect(rule("MO").map((s) => s.slice(0, 10))).toEqual(["2027-05-04", "2027-05-09", "2027-05-18", "2027-05-23"]);
    expect(rule("SU").map((s) => s.slice(0, 10))).toEqual(["2027-05-04", "2027-05-16", "2027-05-18", "2027-05-30"]);
  });

  it("reads the first Friday, the last working day and a day of a named month (WCW-252)", () => {
    const year = (...rules: string[]) => busy(cal(ev("UID:1", "DTSTART:20270108T080000Z", "DTEND:20270108T090000Z", ...rules)), utc("2027-01-01T00:00:00Z"), utc("2029-01-01T00:00:00Z")).busy.map((b) => new Date(b.start).toISOString().slice(0, 10));
    expect(year("RRULE:FREQ=MONTHLY;BYDAY=FR;BYSETPOS=2;COUNT=3")).toEqual(["2027-01-08", "2027-02-12", "2027-03-12"]);
    expect(year("RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;UNTIL=20270401T000000Z").slice(-3)).toEqual(["2027-01-29", "2027-02-26", "2027-03-31"]);
    expect(year("RRULE:FREQ=YEARLY;BYMONTH=5,10;BYDAY=-1SU")).toEqual(["2027-05-30", "2027-10-31", "2028-05-28", "2028-10-29"]);
    expect(year("RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=8")).toEqual(["2027-01-08", "2028-01-08"]);
    expect(year("RRULE:FREQ=WEEKLY;BYMONTH=1;BYDAY=FR;UNTIL=20271231T000000Z")).toEqual(["2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]);
  });

  it("an unknown rule keeps the first time and is counted", () => {
    const r = busy(cal(ev("UID:1", "DTSTART:20270510T060000Z", "DTEND:20270510T070000Z", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU;BYHOUR=6,18")));
    expect(r.busy).toHaveLength(1);
    expect(r.unsupportedRepeats).toBe(1);
  });

  it("an endless rule stops at the range end", () => {
    const r = busy(cal(ev("UID:1", "DTSTART:19700101T060000Z", "DTEND:19700101T070000Z", "RRULE:FREQ=DAILY")));
    expect(r.busy).toHaveLength(31);
  });
});

describe("mergeIntervals", () => {
  it("joins touching and overlapping intervals", () => {
    expect(mergeIntervals([{ start: 3 * H, end: 4 * H }, { start: 0, end: H }, { start: H, end: 2 * H }]))
      .toEqual([{ start: 0, end: 2 * H }, { start: 3 * H, end: 4 * H }]);
  });
});
