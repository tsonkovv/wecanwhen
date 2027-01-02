import { describe, expect, it } from "vitest";
import { dayOf, parseQuickPlan, parseQuickTask, removeSpans } from "./quickEntry";

// Monday 14 December 2026
const TODAY = "2026-12-14";
const p = (line: string, now = "08:00") => parseQuickPlan(line, TODAY, now);

describe("parseQuickPlan", () => {
  it("reads a weekday and a 12-hour time", () => {
    expect(p("Dinner Fri 7pm")).toMatchObject({ title: "Dinner", date: "2026-12-18", from: "19:00", to: "21:00" });
  });
  it("reads ranges, carrying pm to the start", () => {
    expect(p("coffee tomorrow 10:30-11:30")).toMatchObject({ title: "coffee", date: "2026-12-15", from: "10:30", to: "11:30" });
    expect(p("Party sat 7-11pm")).toMatchObject({ title: "Party", date: "2026-12-19", from: "19:00", to: "23:00" });
    expect(p("Brunch sun 11-1pm")).toMatchObject({ from: "11:00", to: "13:00" });
    expect(p("Movie from 8 to 10")).toMatchObject({ title: "Movie", from: "20:00", to: "22:00" });
  });
  it("reads 24-hour times", () => {
    expect(p("Swim 19:30")).toMatchObject({ title: "Swim", from: "19:30", to: "21:30" });
    expect(p("Swim 19h")).toMatchObject({ from: "19:00" });
    expect(p("Swim at 19.30")).toMatchObject({ from: "19:30" });
  });
  it("reads a bare 'at 7' as evening, but morning plans stay morning", () => {
    expect(p("Drinks at 7")).toMatchObject({ title: "Drinks", from: "19:00" });
    expect(p("Breakfast at 8")).toMatchObject({ from: "08:00" });
  });
  it("does not read stray numbers as times", () => {
    const r = p("Dinner for 2");
    expect(r.title).toBe("Dinner for 2");
    expect(r.spans).toEqual([]);
    expect(r.from).toBe("19:00");
    expect(r.timeGuessed).toBe(true);
  });
  it("guesses a slot from the plan's name when no time is typed", () => {
    expect(p("Lunch with Jamie thursday")).toMatchObject({ title: "Lunch with Jamie", date: "2026-12-17", from: "12:30", to: "13:30", timeGuessed: true });
    expect(p("Walk tonight")).toMatchObject({ title: "Walk", date: TODAY, from: "19:00", timeGuessed: true });
    expect(p("Walk")).toEqual({ title: "Walk", spans: [] });
  });
  it("today counts for its own weekday; 'next' skips it", () => {
    expect(p("Gym monday").date).toBe(TODAY);
    expect(p("Gym next monday").date).toBe("2026-12-21");
    expect(p("Gym next monday").title).toBe("Gym");
  });
  it("a time alone lands today if still ahead, else tomorrow", () => {
    expect(p("Call 6pm", "12:00").date).toBe(TODAY);
    expect(p("Call 9am", "12:00").date).toBe("2026-12-15");
  });
  it("a time alone doesn't move the day you are on (WCW-247)", () => {
    expect(dayOf(p("Cinema 19:00-21:00"), "2026-12-30", TODAY)).toBe("2026-12-30");
    expect(dayOf(p("Call 9am", "12:00"), "2026-12-30", TODAY)).toBe("2026-12-30");
    expect(dayOf(p("Cinema 19:00-21:00"), undefined, TODAY)).toBe(TODAY);
    // A day in the name does, "tonight" included.
    expect(dayOf(p("Cinema Fri 19:00"), "2026-12-30", TODAY)).toBe("2026-12-18");
    expect(dayOf(p("Cinema tonight"), "2026-12-30", TODAY)).toBe(TODAY);
    expect(dayOf(p("Cinema"), "2026-12-30", TODAY)).toBe("2026-12-30");
    expect(dayOf(p("Cinema"), undefined, TODAY)).toBeUndefined();
    expect(dayOf(p("Call 9am", "12:00"), TODAY, TODAY)).toBe("2026-12-15"); // today at noon: 9:00 is tomorrow
    const task = (line: string) => { const q = parseQuickTask(line, TODAY, "08:00", [], true); return dayOf({ date: q.due, dateGuessed: q.dueGuessed }, "2026-12-30", TODAY); };
    expect(task("Vet 9am")).toBe("2026-12-30");
    expect(task("Vet Tue 9am")).toBe("2026-12-15");
    expect(task("Bins every Tue 9am")).toBe("2026-12-15");
  });
  it("reads dates, day first, rolling into next year", () => {
    expect(p("Party 24/12").date).toBe("2026-12-24");
    expect(p("Party 24.12.").date).toBe("2026-12-24");
    expect(p("Ski trip 3 jan").date).toBe("2027-01-03");
    expect(p("Ski trip jan 3rd").date).toBe("2027-01-03");
    expect(p("Ski trip 3 Jan").title).toBe("Ski trip");
    expect(p("x 31/02").date).toBeUndefined();
  });
  it("all day", () => {
    expect(p("Hike sat all day")).toMatchObject({ title: "Hike", date: "2026-12-19", allDay: true });
    expect(p("Hike sat all day").from).toBeUndefined();
  });
  it("ignores 'sat' and 'sun' used as words", () => {
    expect(p("Picnic in the sun by the lake").date).toBeUndefined();
    expect(p("Picnic sun").date).toBe("2026-12-20");
    expect(p("Picnic Sun").date).toBe("2026-12-20");
  });
  it("tidies connector words left behind", () => {
    expect(p("Dinner on Friday at 7pm").title).toBe("Dinner");
    expect(p("Dinner at Luigi's on Fri").title).toBe("Dinner at Luigi's");
  });
  it("spans can be removed from the line again", () => {
    const line = "Dinner Fri 7pm";
    const r = p(line);
    expect(removeSpans(line, r.spans.filter((s) => s.kind === "time"))).toBe("Dinner Fri ");
  });
});

import { stillAhead, usualSlot } from "./quickEntry";
describe("usualSlot", () => {
  it("needs a habit", () => {
    expect(usualSlot([])).toEqual({ from: "18:00", to: "20:00" });
    expect(usualSlot([{ from: "19:30", to: "21:00" }])).toEqual({ from: "18:00", to: "20:00" });
    expect(usualSlot([{ from: "19:30", to: "21:00" }, { from: "10:00", to: "11:00" }, { from: "19:30", to: "21:00" }])).toEqual({ from: "19:30", to: "21:00" });
  });
  it("moves a passed slot later today", () => {
    expect(stillAhead({ from: "18:00", to: "20:00" }, true, "18:40")).toEqual({ from: "19:00", to: "21:00" });
    expect(stillAhead({ from: "18:00", to: "20:00" }, false, "18:40")).toEqual({ from: "18:00", to: "20:00" });
    expect(stillAhead({ from: "18:00", to: "20:00" }, true, "23:10")).toEqual({ from: "23:00", to: "23:59" });
  });
});

const people = [{ id: "me", name: "Alex" }, { id: "s", name: "Sam Novak" }, { id: "m", name: "Mark" }];
const t = (line: string, withTime = false) => parseQuickTask(line, TODAY, "08:00", people, withTime);
describe("parseQuickTask", () => {
  it("reads a weekly day, a person and keeps the rest as the title", () => {
    expect(t("Bins every Tue Sam")).toMatchObject({ title: "Bins", repeat: "week", due: "2026-12-15", who: "s" });
    expect(t("Water plants for @Sam fortnightly")).toMatchObject({ title: "Water plants", repeat: "2week", who: "s" });
    expect(t("Buy gift for Sam")).toMatchObject({ title: "Buy gift", who: "s" });
  });
  it("reads repeats and days", () => {
    expect(t("Pay rent monthly")).toMatchObject({ title: "Pay rent", repeat: "month" });
    expect(t("Vacuum daily")).toMatchObject({ repeat: "day" });
    expect(t("Vet tomorrow")).toMatchObject({ title: "Vet", due: "2026-12-15" });
    expect(t("Vet tomorrow").repeat).toBeUndefined();
  });
  it("times only with details on", () => {
    expect(t("Vet tomorrow 9am").title).toBe("Vet 9am");
    expect(t("Vet tomorrow 9am", true)).toMatchObject({ title: "Vet", due: "2026-12-15", time: "09:00" });
  });
  it("no guessed slots, no names as the first word", () => {
    expect(t("Book dinner")).toEqual({ title: "Book dinner", spans: [] });
    expect(t("Mark the boxes")).toEqual({ title: "Mark the boxes", spans: [] });
    expect(t("@Mark the boxes").who).toBe("m");
  });
});

import { parseQuickExpense } from "./quickEntry";
import { parseAmountMinor } from "./money";
const e = (line: string) => parseQuickExpense(line, parseAmountMinor);
describe("parseQuickExpense", () => {
  it("reads an amount at the end or start, with a currency", () => {
    expect(e("Pizza 24,50")).toMatchObject({ title: "Pizza", amount: "24,50" });
    expect(e("Taxi €18")).toMatchObject({ title: "Taxi", amount: "18", currency: "EUR" });
    expect(e("120 Kč parking")).toMatchObject({ title: "parking", amount: "120", currency: "CZK" });
    expect(e("Tickets 1 234,50 CZK")).toMatchObject({ title: "Tickets", amount: "1234,50", currency: "CZK" });
    expect(parseAmountMinor(e("Tickets 1 234,50 CZK").amount!)).toBe(123450);
  });
  it("leaves counts and plain names alone", () => {
    expect(e("2 coffees")).toEqual({ title: "2 coffees" });
    expect(e("Groceries")).toEqual({ title: "Groceries" });
    expect(e("Room 101 deposit")).toEqual({ title: "Room 101 deposit" });
  });
});
