// WCW-198 calendar import v1: dummy fixtures only (src/lib/domain/fixtures/import/), no real calendar data.
process.env.TZ = "Europe/Prague";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUSY_ONLY, countBucket, hashKey, keptIntervals, MAX_BLOCKS, previewCsv, previewIcs, type ImportPreview } from "./calendarImport";
import { IcsImportError } from "./icsImport";
import { readRotaCsv, RotaCsvError, shiftInterval } from "./rotaCsv";

const fx = (name: string) => readFileSync(join(__dirname, "fixtures/import", name), "utf8");
const utc = (s: string) => Date.parse(s);
const H = 3_600_000;
const TZ = "Europe/Prague";
// Monday 10 May 2027 00:00 Prague (UTC+2), 4 weeks.
const W0 = utc("2027-05-09T22:00:00Z");
const W4 = W0 + 28 * 24 * H;
const win = { windowStart: W0, windowEnd: W4, weeks: 4 as const, zone: TZ };
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16);
const PRIVATE = ["TITLE", "DESCRIPTION", "LOCATION", "Jana", "Org Example", "example.com", "private-url", "private-attach", "Sample Work Calendar", "Poznámka", "Příkladová"];
/** What gets kept from a preview: the blocks (times + hash). Nothing else is stored. */
const stored = (p: ImportPreview) => JSON.stringify(p.blocks);

describe("ICS import: provider-style files", () => {
  it("Google: weekly series minus EXDATE, moved instance, busy only by default", () => {
    const p = previewIcs(fx("google.ics"), win);
    // MO/WE/FR 07:00Z from 10 May until 31 May; 12 May excluded; 14 May moved to 07:00-09:00.
    expect(p.blocks.map((b) => iso(b.start))).toEqual([
      "2027-05-10T07:00", "2027-05-14T07:00", "2027-05-17T07:00", "2027-05-19T07:00", "2027-05-21T07:00",
      "2027-05-24T07:00", "2027-05-26T07:00", "2027-05-28T07:00", "2027-05-31T07:00",
    ]);
    expect(p.blocks[1].end - p.blocks[1].start).toBe(2 * H);
    expect(p.left).toMatchObject({ allDay: 1, tentative: 1, free: 1, cancelled: 1 });
    expect(p.calendarNames).toEqual(["Sample Work Calendar"]); // preview only
    for (const word of PRIVATE) expect(stored(p)).not.toContain(word);
  });

  it("toggles add tentative, free and all-day; cancelled never", () => {
    const p = previewIcs(fx("google.ics"), { ...win, toggles: { allDay: true, tentative: true, free: true } });
    const starts = p.blocks.map((b) => iso(b.start));
    expect(starts).toContain("2027-05-11T16:00"); // tentative
    expect(starts).toContain("2027-05-15T08:00"); // free (transparent)
    expect(starts).toContain("2027-05-19T22:00"); // all-day 20 May = Prague midnight
    expect(starts).not.toContain("2027-05-13T16:00"); // cancelled
    expect(p.left.cancelled).toBe(1);
  });

  it("Apple: VTIMEZONE + TZID, DST spring keeps 18:00 local; nights over midnight stay one block both DST ways", () => {
    const a = utc("2027-03-21T23:00:00Z");
    const p = previewIcs(fx("apple.ics"), { windowStart: a, windowEnd: a + 12 * 7 * 24 * H, weeks: 12, zone: TZ });
    const gym = p.blocks.filter((b) => b.end - b.start === 1.5 * H).map((b) => iso(b.start));
    expect(gym).toEqual(["2027-03-22T17:00", "2027-03-29T16:00", "2027-04-05T16:00"]); // 18:00 CET, then 18:00 CEST
    // Spring night 27→28 Mar: 22:00 CET → 06:00 CEST = 7 real hours, one block.
    const spring = keptIntervals(p).find((b) => iso(b.start) === "2027-03-27T21:00")!;
    expect(spring.end).toBe(utc("2027-03-28T04:00:00Z"));
    const b = utc("2027-10-25T23:00:00Z");
    const q = previewIcs(fx("apple.ics"), { windowStart: b, windowEnd: b + 4 * 7 * 24 * H, weeks: 4, zone: TZ });
    // Autumn night 30→31 Oct: 22:00 CEST → 06:00 CET = 9 real hours, one block.
    const autumn = keptIntervals(q).find((x) => iso(x.start) === "2027-10-30T20:00")!;
    expect(autumn.end - autumn.start).toBe(9 * H);
    expect(p.left.allDay).toBe(1); // birthday, off by default
  });

  it("Outlook: Windows zone names, its busy status, an event without a start is counted unreadable", () => {
    const p = previewIcs(fx("outlook.ics"), win);
    expect(p.blocks.map((b) => [iso(b.start), iso(b.end)])).toEqual([["2027-05-10T07:00", "2027-05-10T15:00"]]);
    expect(p.left).toMatchObject({ tentative: 1, free: 1 });
    expect(p.unreadable.no_start).toBe(1);
    expect(p.unreadableTotal).toBe(1);
    expect(stored(p)).not.toContain("Práce");
  });

  it("re-import is idempotent: same hashes, all already imported, nothing doubled", () => {
    const first = previewIcs(fx("google.ics"), win);
    const again = previewIcs(fx("google.ics"), { ...win, previous: new Set(first.blocks.map((b) => b.hash)) });
    expect(again.blocks.map((b) => b.hash)).toEqual(first.blocks.map((b) => b.hash));
    expect(again.alreadyImported).toBe(first.blocks.length);
  });

  it("the same event twice in one file (two calendars) is one block, counted as duplicate", () => {
    const t = fx("outlook.ics").replace("END:VCALENDAR", fx("outlook.ics").split("BEGIN:VEVENT")[1].replace(/^/, "BEGIN:VEVENT").split("END:VEVENT")[0] + "END:VEVENT\r\nEND:VCALENDAR");
    const p = previewIcs(t, win);
    expect(p.blocks).toHaveLength(1);
    expect(p.duplicates).toBe(1);
  });

  it("per-week summary and window range", () => {
    const p = previewIcs(fx("google.ics"), win);
    expect(p.perWeek.map((w) => w.blocks)).toEqual([2, 3, 3, 1]);
    expect(p.from).toBe(utc("2027-05-10T07:00:00Z"));
  });

  it("an endless daily rule is cut at the window, not the safety cap; a hostile rule reports capped", () => {
    const cal = (rule: string, start = "20270510T060000Z") => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART:${start}\r\nDTEND:${start.replace("06", "07")}\r\nRRULE:${rule}\r\nEND:VEVENT\r\nEND:VCALENDAR`;
    expect(previewIcs(cal("FREQ=DAILY"), win).capped).toBe(0);
    // Every 1st of February: 20 000 steps from 1970 run out before reaching 2027 → capped and said.
    expect(previewIcs(cal("FREQ=MONTHLY;BYMONTHDAY=31;INTERVAL=12", "19700201T060000Z"), win).capped).toBe(1);
  });

  it("malformed file is refused kindly", () => {
    expect(() => previewIcs(fx("malformed.ics"), win)).toThrow(IcsImportError);
  });

  it("more blocks than the limit: kept up to the limit, said", () => {
    const evs = Array.from({ length: MAX_BLOCKS + 5 }, (_, i) => `BEGIN:VEVENT\r\nUID:e${i}\r\nDTSTART:${iso(W0 + i * 10 * 60_000).replace(/[-:]/g, "")}00Z\r\nDURATION:PT5M\r\nEND:VEVENT`);
    const p = previewIcs(`BEGIN:VCALENDAR\r\n${evs.join("\r\n")}\r\nEND:VCALENDAR`, win);
    expect(p.blocks).toHaveLength(MAX_BLOCKS);
    expect(p.truncated).toBe(true);
  });
});

describe("CSV rota import", () => {
  it("Czech semicolons, BOM, diacritics headers, dotted dates and times; night shift is one block", () => {
    const p = previewCsv(fx("rota-cs.csv"), win) as ImportPreview;
    expect(p.blocks.map((b) => [iso(b.start), iso(b.end)])).toEqual([
      ["2027-05-10T04:00", "2027-05-10T12:00"],
      ["2027-05-11T20:00", "2027-05-12T04:00"],
      ["2027-05-13T12:00", "2027-05-13T20:00"],
    ]);
    expect(p.left.offDays).toBe(1);
    expect(p.unreadable).toMatchObject({ bad_date: 1, bad_time: 1 });
    expect(stored(p)).not.toContain("Jana");
  });

  it("shift codes are never guessed: asks, then uses the answers", () => {
    const ask = previewCsv(fx("rota-codes.csv"), win);
    expect(ask).toMatchObject({ status: "needs_mapping", codes: ["R", "N"], needColumns: false });
    const p = previewCsv(fx("rota-codes.csv"), { ...win, mapping: { codes: { R: { from: "06:00", to: "14:00" }, N: { from: "22:00", to: "06:00" } } } }) as ImportPreview;
    expect(p.blocks).toHaveLength(3);
    expect(p.left.offDays).toBe(1); // V = volno
  });

  it("ambiguous slash dates ask for the order; unknown columns ask for the columns", () => {
    expect(readRotaCsv("03/04/2027,06:00,14:00\n")).toMatchObject({ status: "needs_mapping", needDateOrder: true, needColumns: false });
    expect(readRotaCsv("03/04/2027,06:00,14:00\n13/04/2027,06:00,14:00\n")).toMatchObject({ status: "ok" });
    expect(readRotaCsv("x;y\nfoo;bar\n")).toMatchObject({ status: "needs_mapping", needColumns: true });
    const r = readRotaCsv("when;a;b\n03/04/2027;06:00;14:00\n", { columns: { date: 0, start: 1, end: 2 }, dateOrder: "mdy" });
    expect(r).toMatchObject({ status: "ok", shifts: [{ date: "2027-03-04", from: "06:00", to: "14:00" }] });
  });

  it("tab-delimited template header and 24:00", () => {
    const r = readRotaCsv("date\tstart\tend\ttype\n2027-05-10\t16:00\t24:00\tlate\n");
    expect(r).toMatchObject({ status: "ok", shifts: [{ to: "24:00" }] });
    const iv = shiftInterval({ date: "2027-05-10", from: "16:00", to: "24:00" }, TZ);
    expect(iv.end - iv.start).toBe(8 * H);
  });

  it("empty or non-CSV files fail kindly", () => {
    expect(() => readRotaCsv("")).toThrow(RotaCsvError);
    expect(() => readRotaCsv("just one column\nand another line\n")).toThrow(RotaCsvError);
  });

  it("DST night in a rota keeps local times", () => {
    const iv = shiftInterval({ date: "2027-10-30", from: "22:00", to: "06:00" }, TZ);
    expect(iv.end - iv.start).toBe(9 * H);
  });
});

// The other hours of a day are called free only where the file really says something about the day (WCW-252).
describe("days that may be called free", () => {
  const ics = (...events: string[][]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((e, i) => ["BEGIN:VEVENT", `UID:t${i}`, ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
  const all = previewIcs(ics(["DTSTART:20270510T070000Z", "DTEND:20270510T080000Z"]), win).freeDays;

  it("a calendar: every day of the chosen weeks", () => {
    expect(all).toHaveLength(28);
    expect([all[0], all[27]]).toEqual(["2027-05-10", "2027-06-06"]);
  });

  it("a calendar: not the days of an event without a readable end, nor of an all-day or maybe event that is left out", () => {
    const text = ics(
      ["DTSTART:20270511T070000Z"], // no end
      ["DTSTART:20270512T070000Z", "DTEND:tomorrow"], // an end that can't be read
      ["DTSTART;VALUE=DATE:20270513", "DTEND;VALUE=DATE:20270515"], // two whole days
      ["DTSTART:20270516T160000Z", "DTEND:20270516T170000Z", "STATUS:TENTATIVE"],
      ["DTSTART:20270517T160000Z", "DTEND:20270517T170000Z", "TRANSP:TRANSPARENT"], // the calendar itself says free
      ["DTSTART:20270518T160000Z", "DTEND:20270518T170000Z", "STATUS:CANCELLED"],
      ["DTSTART:20270519T070000Z", "DTEND:20270519T080000Z"],
    );
    const p = previewIcs(text, win);
    expect(all.filter((d) => !p.freeDays.includes(d))).toEqual(["2027-05-11", "2027-05-12", "2027-05-13", "2027-05-14", "2027-05-16"]);
    expect(p.openDays).toBe(5);
    expect(p.lastDay).toBeNull();
    // Counted as busy, they are known again.
    const q = previewIcs(text, { ...win, toggles: { allDay: true, tentative: true, free: false } });
    expect(all.filter((d) => !q.freeDays.includes(d))).toEqual(["2027-05-11", "2027-05-12"]);
  });

  it("a calendar: a weekly event without an end leaves each of its days open", () => {
    const p = previewIcs(ics(["DTSTART:20270511T070000Z", "RRULE:FREQ=WEEKLY"]), win);
    expect(all.filter((d) => !p.freeDays.includes(d))).toEqual(["2027-05-11", "2027-05-18", "2027-05-25", "2027-06-01"]);
  });

  it("a calendar: not the days a repeat that can't be read may fall on", () => {
    const left = (rule: string, start = "20270511T070000Z") => { const p = previewIcs(ics([`DTSTART:${start}`, "DURATION:PT1H", rule]), win); return [p.unsupported, ...all.filter((d) => !p.freeDays.includes(d)).map((d) => d.slice(5))]; };
    // Only on Tuesdays and Fridays, whatever the rest says; the first one is read.
    expect(left("RRULE:FREQ=WEEKLY;BYDAY=TU,FR;BYHOUR=7,18")).toEqual([1, "05-14", "05-18", "05-21", "05-25", "05-28", "06-01", "06-04"]);
    // Nothing says which days, but it ends.
    expect(left("RRULE:FREQ=DAILY;BYHOUR=7,18;UNTIL=20270514T230000Z")).toEqual([1, "05-12", "05-13", "05-14", "05-15"]);
    expect(left("RRULE:FREQ=HOURLY;UNTIL=20270401T000000Z", "20270301T070000Z")).toEqual([1]);
    expect(left("RRULE:FREQ=MONTHLY;BYDAY=FR;BYSETPOS=1", "20270507T070000Z")).toEqual([0]);
  });

  it("a rota: from its first row to its last, days off too, and not the row without a time", () => {
    const p = previewCsv("date,start,end,type\n2027-05-11,06:00,14:00,early\n2027-05-12,,,off\n2027-05-13,,,\n2027-05-15,14:00,22:00,late\n2027-05-16,,,off\n", win);
    if ("status" in p) throw new Error("not read");
    expect(p.freeDays).toEqual(["2027-05-11", "2027-05-12", "2027-05-14", "2027-05-15", "2027-05-16"]);
    expect([p.openDays, p.lastDay, p.left.offDays]).toEqual([1, "2027-05-16", 2]);
  });

  it("a rota with a date that can't be read: only the days it names", () => {
    const p = previewCsv("date,start,end,type\n2027-05-11,06:00,14:00,early\n2027-13-45,06:00,14:00,early\n2027-05-14,14:00,22:00,late\n", win);
    if ("status" in p) throw new Error("not read");
    expect(p.freeDays).toEqual(["2027-05-11", "2027-05-14"]);
  });
});

describe("helpers", () => {
  it("hash is stable and one-way-looking", () => {
    expect(hashKey("ics|a|1")).toBe(hashKey("ics|a|1"));
    expect(hashKey("ics|a|1")).not.toBe(hashKey("ics|a|2"));
    expect(hashKey("ics|a|1")).toMatch(/^[0-9a-f]{16}$/);
  });
  it("count buckets", () => {
    expect([0, 3, 10, 120, 999].map(countBucket)).toEqual(["0", "1-9", "10-49", "50-199", "200+"]);
  });
  it("busy-only default", () => {
    expect(BUSY_ONLY).toEqual({ allDay: false, tentative: false, free: false });
  });
});
