// WCW-032: a Free Together week at the wall clock, incl. clock-change nights.
import { afterEach, describe, expect, it } from "vitest";
import { atLocal } from "./dates";
import { emptyWeek, isOver, marksOf, spanDays, verdict, withMarks, type Person, type Together } from "./domain/together";
import { ahead, blockRange, datesOf, endedBlocks, endsTonight, lastAhead, namesLine, newerWeek, nightDay, personIntervals, planTimes, topWindows, untilWindow, windowLabel, windowTimes } from "./together";
import { sharedBlocks } from "./domain/together";
import { chipBlocks, chipsFor } from "./domain/answerChips";
import { isNightShift } from "./domain/recovery";
import { localHour } from "./plan";

const H = 3_600_000;
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => { process.env.TZ = ORIGINAL_TZ; });
const run = <T>(tz: string, fn: () => T) => { process.env.TZ = tz; return fn(); };
const person = (name: string, blocks: number[]): Person => {
  const free = emptyWeek();
  blocks.forEach((i) => (free[i] = true));
  return { name, free };
};

describe.each(["Europe/Prague", "America/New_York", "UTC"])("blocks at the wall clock (%s)", (tz) => {
  it("maps the four parts of a day, the late night running into the next day", () => run(tz, () => {
    const w = "2027-05-10";
    expect(blockRange(spanDays(w), 0)).toEqual({ start: atLocal(w, "06:00"), end: atLocal(w, "12:00") });
    expect(blockRange(spanDays(w), 2)).toEqual({ start: atLocal(w, "18:00"), end: atLocal("2027-05-11", "00:00") });
    expect(blockRange(spanDays(w), 3)).toEqual({ start: atLocal("2027-05-11", "00:00"), end: atLocal("2027-05-11", "06:00") });
    expect(blockRange(spanDays(w), 27)).toEqual({ start: atLocal("2027-05-17", "00:00"), end: atLocal("2027-05-17", "06:00") });
  }));

  it("turns a week into merged free and busy runs covering 06:00 day 1 to 06:00 day 8", () => run(tz, () => {
    const w = "2027-05-10";
    const ivs = personIntervals(spanDays(w), person("A", [2, 3, 4]));
    expect(ivs.slice(0, 3).map((i) => i.status)).toEqual(["busy", "free", "busy"]);
    expect(ivs[1]).toMatchObject({ start: atLocal(w, "18:00"), end: atLocal("2027-05-11", "12:00") });
    expect(ivs[0].start).toBe(atLocal(w, "06:00"));
    expect(ivs[ivs.length - 1].end).toBe(atLocal("2027-05-17", "06:00"));
    // back to back, nothing lost
    for (let i = 1; i < ivs.length; i++) expect(ivs[i].start).toBe(ivs[i - 1].end);
  }));

  it("an unmarked late night is sleep: never one stretch that reads as a night shift (fix batch 2026-12-20)", () => run(tz, () => {
    const w = "2027-05-10";
    // Free Mon, Wed and Sat evenings, nothing else: every evening follows a busy day and night.
    const ivs = personIntervals(spanDays(w), person("A", [2, 10, 22]));
    expect(ivs.filter((i) => isNightShift(i, localHour))).toEqual([]);
    expect(ivs.filter((i) => i.status === "free").map((i) => i.start)).toEqual(["2027-05-10", "2027-05-12", "2027-05-15"].map((d) => atLocal(d, "18:00")));
    // Free evening and the next morning, the night between unmarked: that morning is not "sleep after a shift" either.
    expect(personIntervals(spanDays(w), person("B", [2, 4])).filter((i) => isNightShift(i, localHour))).toEqual([]);
  }));
});

describe("clock-change nights", () => {
  it("a late night on spring-forward night in Prague is 5 real hours", () => run("Europe/Prague", () => {
    // 2027-03-28 02:00 → 03:00; the late night after Sat 27 March
    const r = blockRange(spanDays("2027-03-21"), 6 * 4 + 3);
    expect((r.end - r.start) / H).toBe(5);
  }));
  it("a late night on fall-back night in New York is 7 real hours", () => run("America/New_York", () => {
    // 2027-11-07 02:00 → 01:00; the late night after Sat 6 November
    const r = blockRange(spanDays("2027-11-01"), 5 * 4 + 3);
    expect((r.end - r.start) / H).toBe(7);
  }));
});

describe("labels", () => {
  it("names windows by day and part", () => run("UTC", () => {
    const w = "2027-05-10"; // Monday
    expect(windowLabel(spanDays(w), { first: 2, last: 2, blocks: 1 })).toBe("Mon evening");
    expect(windowLabel(spanDays(w), { first: 2, last: 3, blocks: 2 })).toBe("Mon evening → night");
    expect(windowLabel(spanDays(w), { first: 3, last: 4, blocks: 2 })).toBe("Mon night → Tue morning");
  }));
  it("a week that hasn't started is named with its dates, so Sunday isn't tomorrow (WCW-251)", () => run("Europe/Prague", () => {
    const next = spanDays("2027-01-02"); // Saturday; seen on Saturday 26 December
    const sat = atLocal("2026-12-26", "10:00");
    expect(windowLabel(next, { first: 6, last: 6, blocks: 1 }, sat)).toBe("Sun Jan 3 evening");
    expect(windowLabel(next, { first: 6, last: 8, blocks: 3 }, sat)).toBe("Sun Jan 3 evening → Mon Jan 4 morning");
    // On Sunday the 27th, "Sun evening" would be tonight.
    expect(windowLabel(next, { first: 6, last: 6, blocks: 1 }, atLocal("2026-12-27", "10:00"))).toBe("Sun Jan 3 evening");
    // Once it runs, the weekday is enough, as in any other week.
    expect(windowLabel(next, { first: 6, last: 6, blocks: 1 }, atLocal("2027-01-02", "09:00"))).toBe("Sun evening");
  }));
  it("a night belongs to the evening before it, also in how far off it is (WCW-251)", () => run("Europe/Prague", () => {
    const days = spanDays("2026-12-31"); // Thursday
    const night = (d: number) => ({ first: d * 4 + 3, last: d * 4 + 3, blocks: 1 });
    expect(untilWindow(days, night(0), atLocal("2026-12-31", "23:20"))).toBe("In 40 minutes");
    expect(untilWindow(days, night(0), atLocal("2026-12-31", "20:00"))).toBe("In 4 hours");
    expect(untilWindow(days, night(0), atLocal("2026-12-31", "14:00"))).toBe("Later today");
    expect(untilWindow(days, night(0), atLocal("2027-01-01", "00:30"))).toBe("Right now");
    expect(untilWindow(days, night(1), atLocal("2026-12-31", "14:00"))).toBe("Tomorrow");
    expect(untilWindow(days, night(2), atLocal("2026-12-31", "14:00"))).toBe("In 2 days");
    // The other parts of a day are what they were.
    expect(untilWindow(days, { first: 6, last: 7, blocks: 2 }, atLocal("2026-12-31", "23:20"))).toBe("Tomorrow");
    expect(untilWindow(days, { first: 2, last: 3, blocks: 2 }, atLocal("2026-12-31", "10:00"))).toBe("Later today");
  }));
  it("joins names for the card", () => {
    const t = (n: number): Together => ({ v: 1, week: "2027-05-10", people: Array.from({ length: n }, (_, i) => person(["Alex", "Sam", "Robin", "Kim", "Jo"][i], [])) });
    expect(namesLine(t(2))).toBe("Alex & Sam");
    expect(namesLine(t(3))).toBe("Alex, Sam & Robin");
    expect(namesLine(t(5))).toBe("Alex, Sam + 3");
    expect(namesLine(t(2), true)).toBe("A. & S.");
  });
});

// WCW-247 (mobile audit 2026-12-26, critical 2): a time that is over can't be picked, offered or exported.
describe("times that are over", () => {
  const SAT = "2026-12-26"; // the audit's own day, a Saturday
  const days = spanDays(SAT);
  const at = (day: string, time: string) => atLocal(day, time);
  const both = (blocks: number[], week = SAT): Together => ({ v: 1, week, people: [person("Alex", blocks), person("Sam", blocks)] });
  const bestOf = (t: Together, now: number) => { const live = ahead(t, now); const d = spanDays(t.week, t.span); const w = topWindows(sharedBlocks(live.people), 1, d)[0]; return w ? windowLabel(d, w) : null; };

  it("the audit's own case: on Saturday afternoon, Saturday morning can't win", () => run("Europe/Prague", () => {
    const t = both([0]);
    expect(bestOf(t, at(SAT, "08:00"))).toBe("Sat morning");
    expect(bestOf(t, at(SAT, "15:30"))).toBeNull();
    expect(verdict(ahead(t, at(SAT, "15:30")).people, days).kind).toBe("none");
    // With a later time in the link, that one is the best bet, however long the morning was.
    expect(bestOf(both([0, 1, 10]), at(SAT, "19:00"))).toBe("Mon evening");
  }));

  it("a block counts while an hour of it is left", () => run("Europe/Prague", () => {
    expect(endedBlocks(days, at(SAT, "11:00")).slice(0, 4)).toEqual([false, false, false, false]);
    expect(endedBlocks(days, at(SAT, "11:01")).slice(0, 4)).toEqual([true, false, false, false]);
    expect(endedBlocks(days, at(SAT, "15:30")).slice(0, 5)).toEqual([true, false, false, false, false]);
    expect(endedBlocks(days, at(SAT, "23:30")).slice(0, 5)).toEqual([true, true, true, false, false]);
    expect(endedBlocks(days, at("2026-12-25", "10:00")).some(Boolean)).toBe(false);
  }));

  it("a night belongs to the evening before it and runs past midnight", () => run("Europe/Prague", () => {
    // Saturday's night is Sunday 0:00 to 6:00.
    expect(endedBlocks(days, at("2026-12-27", "02:00")).slice(0, 8)).toEqual([true, true, true, false, false, false, false, false]);
    expect(endedBlocks(days, at("2026-12-27", "05:30")).slice(0, 8)).toEqual([true, true, true, true, false, false, false, false]);
    expect(bestOf(both([2, 3]), at("2026-12-27", "01:00"))).toBe("Sat night");
  }));

  it("the short night of the clock change still ends at 6:00", () => run("Europe/Prague", () => {
    const d = spanDays("2027-03-27");
    expect(endedBlocks(d, at("2027-03-28", "04:59"))[3]).toBe(false);
    expect(endedBlocks(d, at("2027-03-28", "05:01"))[3]).toBe(true);
  }));

  it("what goes into a calendar never starts in the past", () => run("Europe/Prague", () => {
    const w = topWindows(sharedBlocks(both([1, 2]).people), 1, days)[0];
    expect(windowTimes(days, w, at(SAT, "09:00"))).toEqual({ start: at(SAT, "12:00"), end: at("2026-12-27", "00:00") });
    expect(windowTimes(days, w, at(SAT, "15:32"))).toEqual({ start: at(SAT, "15:45"), end: at("2026-12-27", "00:00") });
  }));

  it("a link works until its last marked time, not until its last day (WCW-251)", () => run("Europe/Prague", () => {
    const one = (blocks: number[]): Together => ({ v: 1, week: SAT, people: [person("Ana", blocks)] });
    expect(lastAhead(one([2]), at(SAT, "10:00"))).toBe(SAT);
    expect(lastAhead(one([2]), at("2026-12-27", "11:00"))).toBeNull();
    expect(lastAhead(one([2, 14]), at(SAT, "10:00"))).toBe("2026-12-29");
    // Saturday's night is Saturday's until six in the morning.
    expect(lastAhead(one([3]), at("2026-12-27", "02:00"))).toBe(SAT);
    // In an answered link, everybody's times count.
    expect(lastAhead({ ...one([2]), people: [person("Ana", [2]), person("Sam", [6])] }, at("2026-12-27", "11:00"))).toBe("2026-12-27");
  }));

  it("works until tonight only when the evening or the night is marked (WCW-251)", () => run("Europe/Prague", () => {
    const one = (blocks: number[]): Together => ({ v: 1, week: SAT, people: [person("Ana", blocks)] });
    expect([[0], [1], [2], [3], [0, 2]].map((b) => endsTonight(one(b), at(SAT, "08:00")))).toEqual([false, false, true, true, true]);
    expect(endsTonight({ ...one([0]), people: [person("Ana", [0]), person("Sam", [2])] }, at(SAT, "08:00"))).toBe(true);
  }));

  it("the last night of a link is part of its last day (WCW-251)", () => run("Europe/Prague", () => {
    const t = both([27]); // Friday 1 January, the night
    expect([nightDay(at("2027-01-01", "23:20")), nightDay(at("2027-01-02", "00:30"))]).toEqual(["2027-01-01", "2027-01-01"]);
    expect(isOver(t, nightDay(at("2027-01-02", "04:59")))).toBe(false);
    expect(isOver(t, nightDay(at("2027-01-02", "05:01")))).toBe(true);
    // The night of the clock change as well: its morning comes at five by the clock, not five hours after midnight.
    expect([nightDay(at("2027-03-28", "04:59")), nightDay(at("2027-03-28", "05:01"))]).toEqual(["2027-03-27", "2027-03-28"]);
  }));

  it("the link itself keeps every time: only what is shown changes", () => run("Europe/Prague", () => {
    const t = both([0, 6]);
    ahead(t, at(SAT, "15:30"));
    expect(t.people[0].free[0]).toBe(true);
    expect(isOver(t, "2026-12-26")).toBe(false);
  }));

  it("a quick answer isn't offered when every time it stands for is over", () => run("Europe/Prague", () => {
    // The last day of a link, in the evening.
    expect(chipsFor(["2026-12-28"])).toEqual(["evenings", "mornings", "afternoons", "late"]);
    expect(chipsFor(["2026-12-28"], endedBlocks(["2026-12-28"], at("2026-12-28", "19:00")))).toEqual(["evenings", "late"]);
  }));
});

// WCW-247 (critical 3): looking at another range never loses what was marked.
describe("marks are kept per day, whatever range is on screen", () => {
  const week = spanDays("2026-12-26");
  const weekends = spanDays("2026-12-26", "weekends");
  const evenings = (days: string[]) => days.flatMap(() => [false, false, true, false]);
  const count = (free: boolean[]) => free.filter(Boolean).length;

  it("the audit's own case: seven evenings, a look at Weekends, seven evenings again", () => {
    const marks = withMarks({}, week, evenings(week));
    expect(count(marksOf(marks, weekends))).toBe(2);
    expect(count(marksOf(marks, week))).toBe(7);
  });
  it("a weekend link holds only its own days, and what is marked there joins the rest", () => {
    let marks = withMarks({}, week, evenings(week));
    const free = marksOf(marks, weekends);
    expect(free).toHaveLength(weekends.length * 4);
    free[0] = true; // Saturday morning too
    marks = withMarks(marks, weekends, free);
    expect(count(marksOf(marks, week))).toBe(8);
    expect(count(marksOf(marks, spanDays("2026-12-26", "fortnight")))).toBe(8);
  });
  it("clearing the days on screen leaves the others", () => {
    let marks = withMarks({}, week, evenings(week));
    marks = withMarks(marks, weekends, emptyWeek(weekends.length * 4));
    expect(count(marksOf(marks, week))).toBe(5);
  });
});

describe("the days a shortcut marks, in words (WCW-249)", () => {
  const plain = (x: string) => x.replace(/[\u2009\u202f\u00a0]/g, " ").replace(/\s*–\s*/g, "–");
  const week = spanDays("2026-12-26");
  it("says one stretch once, and names the days that stand apart", () => {
    expect(plain(datesOf(week, chipBlocks(week, "evenings")))).toBe("Dec 26–Jan 1");
    expect(plain(datesOf(week, chipBlocks(week, "weekend")))).toBe("Dec 26–27, Jan 1");
  });
  it("leaves out what has passed", () => {
    const left = chipBlocks(week, "mornings").filter((i) => i >= 4);
    expect(plain(datesOf(week, left))).toBe("Dec 27–Jan 1");
    expect(datesOf(week, [])).toBe("");
  });
  it("many weekends are the stretch from the first to the last", () => {
    const days = spanDays("2027-01-02", "weekends");
    expect(plain(datesOf(days, chipBlocks(days, "evenings")))).toBe("Jan 2–24");
  });
});

describe("a later link with the same people (WCW-252)", () => {
  const days = spanDays("2027-05-10");
  type Held = ReturnType<typeof personIntervals>[number] & { id: string; label?: string };
  const kept = (p: Person, on = days): Held[] => personIntervals(on, p).map((x, i) => ({ ...x, id: `a${i}` }));
  const after = (old: Held[], r: ReturnType<typeof newerWeek>) => [...old.filter((a) => !r.gone.has(a.id)), ...r.add].map(({ start, end, status }) => ({ start, end, status })).sort((a, b) => a.start - b.start);
  /** Hours of each status, so that a stretch cut in two counts as the same. */
  const hours = (list: { start: number; end: number; status: string }[]) => list.flatMap((x) => Array.from({ length: (x.end - x.start) / H }, (_, i) => `${x.start + i * H} ${x.status}`)).sort();
  it.each(["Europe/Prague", "America/New_York", "UTC"])("takes the newer answer on every day that only a link had filled (%s)", (tz) => run(tz, () => {
    const newer = person("Sam", [0, 6, 7, 8, 19]);
    for (const older of [person("Sam", [2, 3, 4, 10]), person("Sam", []), person("Sam", days.flatMap((_, d) => [0, 1, 2, 3].map((k) => d * 4 + k)))]) {
      const old = kept(older);
      expect(hours(after(old, newerWeek(old, days, newer)))).toEqual(hours(personIntervals(days, newer)));
    }
    expect(newerWeek([], days, newer).add).toEqual(personIntervals(days, newer));
  }));
  it("changes nothing for the same answer, and keeps the days around the new link's", () => run("Europe/Prague", () => {
    const old = kept(person("Sam", [2, 3, 4, 10]));
    expect(newerWeek(old, days, person("Sam", [2, 3, 4, 10]))).toEqual({ gone: new Set(), add: [] });
    // Three days on: the first three days are as they were, also where one stretch ran over into the new days.
    const on = days.slice(3), newer = person("Sam", [0]), r = newerWeek(old, spanDays(on[0]), newer);
    const cut = atLocal(on[0], "06:00");
    expect(hours(after(old, r).filter((x) => x.start < cut))).toEqual(hours(personIntervals(days, person("Sam", [2, 3, 4, 10])).flatMap((x) => (x.start < cut ? [{ ...x, end: Math.min(x.end, cut) }] : []))));
  }));
  it("leaves a day alone that was painted by the hour, named, or marked in part", () => run("Europe/Prague", () => {
    const at = (day: string, from: string, to: string, more: Partial<Held> = {}): Held => ({ id: `${day}${from}`, start: atLocal(day, from), end: atLocal(day, to), status: "busy", ...more });
    const old = [at("2027-05-10", "08:30", "16:00"), at("2027-05-11", "06:00", "18:00", { label: "Work" }), at("2027-05-12", "18:00", "23:00", { status: "free" }), at("2027-05-13", "12:00", "18:00", { status: "free" })];
    const r = newerWeek(old, days, person("Sam", days.map((_, d) => d * 4 + 2)));
    expect(r.gone.size).toBe(0);
    expect(r.add.filter((x) => x.status === "free").map((x) => x.start)).toEqual(["2027-05-14", "2027-05-15", "2027-05-16"].map((d) => atLocal(d, "18:00")));
  }));
  it("a night shift that ends in the morning doesn't keep the day after from changing", () => run("Europe/Prague", () => {
    const shift: Held = { id: "n", start: atLocal("2027-05-10", "22:00"), end: atLocal("2027-05-11", "08:00"), status: "busy" };
    const r = newerWeek([shift], days, person("Sam", [2, 6]));
    expect(r.add.filter((x) => x.status === "free").map((x) => x.start)).toEqual([atLocal("2027-05-11", "18:00")]);
  }));
  it("a holiday from a calendar file is nobody's link: its days stay, the ones around it don't wait for it (WCW-254)", () => run("Europe/Prague", () => {
    for (const [from, to] of [[2, 2], [2, 4]]) {
      const off: Held = { id: "off", start: atLocal(days[from], "00:00"), end: atLocal(days[to], "24:00"), status: "busy" };
      const r = newerWeek([off], days, person("Sam", days.map((_, d) => d * 4 + 2)));
      expect(r.gone.size).toBe(0);
      expect(r.add.filter((x) => x.status === "free").map((x) => x.start)).toEqual(days.filter((_, d) => d < from || d > to).map((d) => atLocal(d, "18:00")));
    }
  }));
});

describe("the two hours that go into a calendar (WCW-252)", () => {
  const days = spanDays("2027-05-10");
  const times = (blocks: number[], now: string) => {
    const free = emptyWeek().map((_, i) => blocks.includes(i));
    const t = planTimes(days, topWindows(free, 1, days)[0], atLocal("2027-05-10", now));
    const clock = (ms: number) => { const d = new Date(ms); return `${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    return `${clock(t.start)} ${clock(t.end)}`;
  };
  it.each([
    ["an evening", [6], "10:00", "11 18:00 11 20:00"],
    ["a morning", [4], "10:00", "11 10:00 11 12:00"],
    ["an afternoon", [5], "10:00", "11 12:00 11 14:00"],
    ["a night", [7], "10:00", "12 00:00 12 02:00"],
    ["a whole day", [4, 5, 6], "10:00", "11 18:00 11 20:00"],
    ["one that starts the evening before", [2, 3, 4, 5, 6], "10:00", "10 18:00 10 20:00"],
    ["a morning that is running", [0], "10:10", "10 10:15 10 12:00"],
    ["an evening that is running", [2], "19:20", "10 19:30 10 21:30"],
    ["the last hour of one", [2], "22:55", "10 23:00 11 00:00"],
    ["the day from now on", [0, 1, 2], "10:10", "10 18:00 10 20:00"],
  ])("%s", (_, blocks, now, want) => run("Europe/Prague", () => expect(times(blocks, now)).toBe(want)));
});
