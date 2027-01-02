// .ics export of a plan (WCW-030). Runs in a zone with DST.
process.env.TZ = "Europe/Prague";

import { describe, expect, it } from "vitest";
import { icsEscape, icsFileName, icsFold, planToIcs, reminderToIcs } from "./ics";
import { intervalFrom } from "../dates";

const NOW = Date.UTC(2027, 9, 1, 8, 0, 0);
const lines = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");

describe("planToIcs", () => {
  it("guards the fixture: this file runs in Europe/Prague", () => {
    expect(new Date(Date.UTC(2027, 0, 15, 12)).getTimezoneOffset()).toBe(-60);
  });

  it("writes a timed plan in UTC with CRLF line endings and a stable UID", () => {
    const { start, end } = intervalFrom("2027-10-28", "19:30", "21:00");
    const ics = planToIcs({ id: "ev1", title: "Dinner", start, end, allDay: false }, NOW);
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    const l = lines(ics);
    expect(l[0]).toBe("BEGIN:VCALENDAR");
    expect(l).toContain("VERSION:2.0");
    expect(l).toContain("UID:ev1@wecanwhen.app");
    expect(l).toContain("DTSTAMP:20271001T080000Z");
    // Prague is still on summer time (UTC+2) on 28 October 2027.
    expect(l).toContain("DTSTART:20271028T173000Z");
    expect(l).toContain("DTEND:20271028T190000Z");
    expect(l).toContain("SUMMARY:Dinner");
    expect(l.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(1);
    expect(l.at(-2)).toBe("END:VCALENDAR");
  });

  it("reminds an hour before a timed plan, inside the event (WCW-047)", () => {
    const { start, end } = intervalFrom("2027-10-28", "19:30", "21:00");
    const l = lines(planToIcs({ id: "ev1", title: "Dinner", start, end, allDay: false }, NOW));
    const a = l.indexOf("BEGIN:VALARM");
    expect(a).toBeGreaterThan(l.indexOf("BEGIN:VEVENT"));
    expect(l.indexOf("END:VALARM")).toBeLessThan(l.indexOf("END:VEVENT"));
    expect(l.slice(a, l.indexOf("END:VALARM"))).toEqual(["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Dinner", "TRIGGER:-PT1H"]);
  });

  it("reminds at 09:00 the day before an all-day plan", () => {
    const { start } = intervalFrom("2027-10-28", "00:00", "00:00");
    const l = lines(planToIcs({ id: "ev2", title: "Trip", start, end: start + 86_400_000, allDay: true }, NOW));
    expect(l).toContain("TRIGGER:-PT15H");
  });

  it("keeps overnight plans as one entry across midnight", () => {
    const { start, end } = intervalFrom("2027-07-02", "22:00", "02:00");
    const l = lines(planToIcs({ id: "n", title: "Night out", start, end, allDay: false }, NOW));
    expect(l).toContain("DTSTART:20270702T200000Z");
    expect(l).toContain("DTEND:20270703T000000Z");
  });

  it("keeps the real length on DST nights", () => {
    // Autumn: 01:00–04:00 on 31 October is 4 real hours (02:00–03:00 happens twice).
    const { start, end } = intervalFrom("2027-10-31", "01:00", "04:00");
    const l = lines(planToIcs({ id: "d", title: "Shift", start, end, allDay: false }, NOW));
    expect(l).toContain("DTSTART:20271030T230000Z");
    expect(l).toContain("DTEND:20271031T030000Z");
  });

  it("writes an all-day plan as local dates with an exclusive end", () => {
    const { start, end } = intervalFrom("2027-03-28", "00:00", "00:00"); // spring-forward day, 23 h
    const l = lines(planToIcs({ id: "a", title: "Trip", start, end, allDay: true }, NOW));
    expect(l).toContain("DTSTART;VALUE=DATE:20270328");
    expect(l).toContain("DTEND;VALUE=DATE:20270329");
    expect(l.some((x) => x.startsWith("DTSTART:"))).toBe(false);
  });

  it("an all-day plan with no length still lasts one day", () => {
    const { start } = intervalFrom("2027-05-01", "00:00", "00:00");
    const l = lines(planToIcs({ id: "z", title: "May Day", start, end: start, allDay: true }, NOW));
    expect(l).toContain("DTSTART;VALUE=DATE:20270501");
    expect(l).toContain("DTEND;VALUE=DATE:20270502");
  });

  it("escapes text and adds the note as a description", () => {
    const l = lines(planToIcs({ id: "e", title: "Pizza, beer; games\\fun", start: NOW, end: NOW + 3_600_000, allDay: false, note: "Bring cards\nand snacks" }, NOW));
    expect(l).toContain("SUMMARY:Pizza\\, beer\\; games\\\\fun");
    expect(l).toContain("DESCRIPTION:Bring cards\\nand snacks");
  });

  it("leaves out an empty note and names an untitled plan", () => {
    const l = lines(planToIcs({ id: "u", title: "  ", start: NOW, end: NOW, allDay: false, note: " " }, NOW));
    expect(l).toContain("SUMMARY:Plan");
    // The reminder's own DESCRIPTION (required by RFC 5545 for DISPLAY alarms) is not a note.
    const event = l.slice(0, l.indexOf("BEGIN:VALARM"));
    expect(event.some((x) => x.startsWith("DESCRIPTION"))).toBe(false);
  });
});

describe("icsFold", () => {
  it("leaves short lines alone", () => {
    expect(icsFold("SUMMARY:Dinner")).toBe("SUMMARY:Dinner");
  });

  it("folds at 75 octets without splitting multi-byte characters", () => {
    const line = "SUMMARY:" + "Večeře u babičky 🍲 ".repeat(8);
    const folded = icsFold(line);
    const enc = new TextEncoder();
    for (const part of folded.split("\r\n")) expect(enc.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
    expect(folded).not.toContain("�");
  });
});

describe("icsEscape and icsFileName", () => {
  it("escapes CRLF and lone CR", () => {
    expect(icsEscape("a\r\nb\rc")).toBe("a\\nb\\nc");
  });

  it("makes a safe file name", () => {
    expect(icsFileName("Dinner at Mia's")).toBe("dinner-at-mia-s.ics");
    expect(icsFileName("Večeře u babičky")).toBe("vecere-u-babicky.ics");
    expect(icsFileName("🎉🎉")).toBe("plan.ics");
    expect(icsFileName("../../etc/passwd")).toBe("etc-passwd.ics");
  });
});

describe("reminderToIcs (WCW-224)", () => {
  it("on a date shortened to fit its month it still comes round on the day it stands for", () => {
    const l = lines(reminderToIcs({ id: "r1", title: "Boiler service", due: "2027-02-28", days: 14, months: 6, start: "2026-08-31" }, NOW));
    expect(l).toContain("DTSTART;VALUE=DATE:20270228");
    expect(l).toContain("RRULE:FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=28,29,30,31;BYSETPOS=-1");
    // Moved to another day since: the first one no longer counts.
    expect(lines(reminderToIcs({ id: "r1", title: "x", due: "2027-02-20", days: 14, months: 6, start: "2026-08-31" }, NOW))).toContain("RRULE:FREQ=MONTHLY;INTERVAL=6");
  });
  const of = (o: Partial<Parameters<typeof reminderToIcs>[0]>) => lines(reminderToIcs({ id: "r1", title: "Car insurance", due: "2028-03-14", days: 30, months: 12, ...o }, NOW));
  it("is an all-day entry every year that speaks up at 9:00 its days before", () => {
    const l = of({});
    expect(l).toContain("DTSTART;VALUE=DATE:20280314");
    expect(l).toContain("DTEND;VALUE=DATE:20280315");
    expect(l).toContain("RRULE:FREQ=YEARLY;INTERVAL=1");
    expect(l).toContain("SUMMARY:Car insurance");
    expect(l).toContain("TRIGGER:-P29DT15H"); // 30 days before its midnight, plus 9 hours
    expect(l.at(-2)).toBe("END:VCALENDAR");
  });
  it("on the day itself it is 9:00 that day; once has no rule", () => {
    expect(of({ days: 0 })).toContain("TRIGGER:PT9H");
    expect(of({ days: 1 })).toContain("TRIGGER:-P0DT15H");
    expect(of({ months: 0 }).some((x) => x.startsWith("RRULE"))).toBe(false);
  });
  it("keeps to the end of the month where a month has no such day", () => {
    expect(of({ months: 6, due: "2028-08-31" })).toContain("RRULE:FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=28,29,30,31;BYSETPOS=-1");
    expect(of({ due: "2028-02-29" })).toContain("RRULE:FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=28,29;BYSETPOS=-1");
    expect(of({ due: "2028-08-31", months: 24 })).toContain("RRULE:FREQ=YEARLY;INTERVAL=2");
    expect(of({ months: 3 })).toContain("RRULE:FREQ=MONTHLY;INTERVAL=3");
  });
});
