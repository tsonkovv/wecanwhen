import { describe, expect, it } from "vitest";
import { comesUp, firstDue, givenTopic, groupReminders, guessAbout, leadChoices, leadFor, nextDates, remindOf, reopens, resting, snoozeTo, stageOf, topicOf, yearAhead, type Reminding } from "./remind";
import { REMINDER_IDEAS } from "../remindText";
import bg from "../i18n/messages/bg.json";
import cs from "../i18n/messages/cs.json";
import pl from "../i18n/messages/pl.json";
import uk from "../i18n/messages/uk.json";
import { nextDue } from "./repeat";

const today = "2026-12-24";
const t = (o: Partial<Reminding> & { due?: string; days?: number }): Reminding => ({ id: "a", title: "Car insurance", done: false, due: "2027-03-14", remind: { days: o.days ?? 30, ...(o.remind as object) }, ...Object.fromEntries(Object.entries(o).filter(([k]) => k !== "days" && k !== "remind")) });

describe("what is a reminder", () => {
  it("reads a clean one and drops what it doesn't know", () => {
    expect(remindOf({ remind: { days: 30, about: "car", last: "2026-03-14", later: "2027-02-20", x: 1 } })).toEqual({ days: 30, about: "car", last: "2026-03-14", later: "2027-02-20" });
    expect(remindOf({ remind: { days: 30, about: "spaceship", last: "soon" } })).toEqual({ days: 30 });
  });
  it("anything damaged is an ordinary to-do, never lost", () => {
    for (const remind of [undefined, null, 30, "30", [], {}, { days: -1 }, { days: 4000 }, { days: 1.5 }]) expect(remindOf({ remind })).toBeUndefined();
  });
});

describe("when it comes up", () => {
  it("rests until its days before, then stays up until done", () => {
    const x = t({});
    expect(comesUp(x)).toBe("2027-02-12");
    expect(stageOf(x, today)).toBe("rest");
    expect(stageOf(x, "2027-02-11")).toBe("rest");
    expect(stageOf(x, "2027-02-12")).toBe("up");
    expect(stageOf(x, "2027-03-14")).toBe("up");
    expect(stageOf(x, "2027-03-15")).toBe("late");
    expect(stageOf({ ...x, done: true }, "2027-03-15")).toBe("done");
  });
  it("only a resting reminder is held back from lists", () => {
    expect(resting(t({}), today)).toBe(true);
    expect(resting(t({}), "2027-03-01")).toBe(false);
    expect(resting({ ...t({}), done: true }, today)).toBe(false);
    expect(resting({ id: "b", title: "Bins", done: false, due: "2027-03-14" }, today)).toBe(false);
  });
  it("put off: quiet again until that day, but never past the date itself", () => {
    const x = t({ remind: { days: 30, later: "2027-02-20" } as never });
    expect(comesUp(x)).toBe("2027-02-20");
    expect(comesUp(t({ remind: { days: 30, later: "2027-05-01" } as never }))).toBe("2027-03-14");
    expect(comesUp(t({ remind: { days: 30, later: "2027-01-01" } as never }))).toBe("2027-02-12");
  });
  it("a week's peace is offered only while there is more than a week left", () => {
    expect(snoozeTo(t({}), "2027-02-15")).toBe("2027-02-22");
    expect(snoozeTo(t({}), "2027-03-07")).toBeNull();
    expect(snoozeTo(t({}), "2027-03-20")).toBeNull();
    expect(snoozeTo(t({}), today)).toBeNull(); // it rests anyway
  });
});

describe("the next time", () => {
  it("insurance keeps its date, however early it is done", () => {
    const r = { every: "month" as const, interval: 12, start: "2026-03-14" };
    expect(nextDue(r, "2027-03-14", "2027-02-20")).toBe("2028-03-14");
  });
  it("a check-up counts from the day it was done", () => {
    const r = { every: "month" as const, interval: 6, start: "2026-09-10", fromDone: true };
    expect(nextDue(r, "2027-03-10", "2027-04-02")).toBe("2027-10-02");
    expect(nextDue(r, "2027-03-10", "2027-02-20")).toBe("2027-08-20");
    expect(nextDue({ ...r, start: "2026-08-31" }, "2026-08-31", "2026-08-31")).toBe("2027-02-28");
  });
  it("from when it was last done: the next date, or today when it is already due", () => {
    expect(firstDue("2026-03-14", 12, false, today)).toBe("2027-03-14");
    expect(firstDue("2024-03-14", 12, false, today)).toBe("2027-03-14"); // a date that comes round every year
    expect(firstDue("2024-03-14", 12, true, today)).toBe(today); // a check-up last done two years ago is due now
    expect(firstDue("2026-10-01", 6, true, today)).toBe("2027-04-01");
  });
  it("every date in the next months, from the one it stands on", () => {
    expect(nextDates(t({ due: "2027-03-20", repeat: { every: "month", interval: 12, start: "2026-03-14" } }), "2029-12-31")).toEqual(["2027-03-20", "2028-03-14", "2029-03-14"]); // the day was moved once
    expect(nextDates(t({ due: "2027-02-01", repeat: { every: "month", interval: 6, start: "2027-02-01" } }), "2027-11-30")).toEqual(["2027-02-01", "2027-08-01"]);
    expect(nextDates(t({ due: "2027-02-01", repeat: { every: "month", interval: 6, start: "2020-01-15", fromDone: true } }), "2027-11-30")).toEqual(["2027-02-01", "2027-08-01"]);
    expect(nextDates(t({ due: "2027-02-01" }), "2027-11-30")).toEqual(["2027-02-01"]);
  });
});

describe("the year ahead", () => {
  const list = [
    t({ id: "ins", due: "2027-03-14", repeat: { every: "month", interval: 12, start: "2026-03-14" } }),
    t({ id: "dent", due: "2027-02-01", repeat: { every: "month", interval: 6, start: "2027-02-01" } }),
    t({ id: "late", due: "2026-11-02" }),
    t({ id: "far", due: "2029-05-01" }),
    t({ id: "gone", due: "2027-01-01", done: true }),
    { id: "bins", title: "Bins", done: false, due: "2026-12-29" },
  ];
  it("twelve months from this one, each date in its month; what is late sits in this one", () => {
    const y = yearAhead(list, today);
    expect(y.map((m) => m.month)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11"]);
    expect(y.map((m) => m.on.map((o) => o.id).join())).toEqual(["late", "", "dent", "ins", "", "", "", "", "dent", "", "", ""]);
  });
  it("the list: what is up first (late, then soonest), the rest by month, done at the end", () => {
    const g = groupReminders([...list, t({ id: "soon", due: "2027-01-10" })], today);
    expect(g.up.map((x) => x.id)).toEqual(["late", "soon"]);
    expect(g.later.map((x) => x.id)).toEqual(["dent", "ins", "far"]);
    expect(g.done.map((x) => x.id)).toEqual(["gone"]);
  });
});

describe("how early to say it", () => {
  it("fits how often it comes round", () => {
    expect(leadFor(0)).toBe(30);
    expect(leadFor(1)).toBe(3);
    expect(leadFor(3)).toBe(7);
    expect(leadFor(6)).toBe(14);
    expect(leadFor(12)).toBe(30);
  });
  it("never offers a heads-up as long as the wait itself", () => {
    expect(leadChoices(3)).toEqual([0, 3, 7, 14, 30]);
    expect(leadChoices(6)).toEqual([0, 3, 7, 14, 30, 60, 90]);
    expect(leadChoices(12)).toEqual([0, 3, 7, 14, 30, 60, 90, 180]);
    expect(leadChoices(0)).toEqual([0, 3, 7, 14, 30, 60, 90, 180]);
    expect(leadChoices(3, 90)).toContain(90); // what it already has always shows
  });
});

describe("what a line is about", () => {
  it.each([
    ["Car insurance", "car"], ["Dentist", "health"], ["Boiler service", "home"], ["Renew my passport", "papers"], ["Tax return", "money"], ["Vet for Rex", "pets"], ["Mia's birthday", "people"],
    ["STK auta", "car"], ["Zubař", "health"], ["Revize kotle", "home"], ["Občanský průkaz", "papers"],
    ["Domácí zvířata: očkování", "pets"], ["Výročí svatby", "people"], ["Kot: szczepienie", "pets"], ["Kontrola kotła", "home"], ["Технічний огляд авто", "car"], ["Застраховка на колата", "car"],
    ["Ubezpieczenie samochodu", "car"], ["Dentysta", "health"], ["Паспорт", "papers"], ["Стоматолог", "health"], ["Зъболекар", "health"], ["Данъчна декларация", "money"],
  ])("%s → %s", (line, about) => { expect(guessAbout(line)).toBe(about); });
  it("says nothing when it can't tell", () => {
    expect(guessAbout("Something odd")).toBeUndefined();
    expect(guessAbout("Card")).toBeUndefined(); // not a car
    expect(guessAbout("")).toBeUndefined();
  });
  // An idea's picture is never contradicted by its own words, in any language of the app.
  it.each([["en", {}], ["cs", cs], ["pl", pl], ["uk", uk], ["bg", bg]] as [string, Record<string, unknown>][])("%s: every idea reads as its own topic, or as nothing", (_lang, messages) => {
    const wrong = REMINDER_IDEAS.map((i) => ({ title: (messages[i.title] as string) ?? i.title, about: i.about, guess: guessAbout((messages[i.title] as string) ?? i.title) }))
      .filter((x) => x.guess && x.guess !== x.about);
    expect(wrong).toEqual([]);
  });
  it("a half-typed word leaves nothing behind", () => {
    expect(topicOf("Car", undefined)).toBe("car");
    expect(topicOf("Cardiologist", undefined)).toBeUndefined();
  });
  it("the topic of an idea or a saved reminder stays while the words say nothing else", () => {
    const flu = givenTopic("Something odd", "health");
    expect(topicOf("Something odd, again", flu)).toBe("health");
    expect(topicOf("Something odd for the car", flu)).toBe("car");
    // The words point elsewhere from the start (a home policy that reads as money): adding one changes nothing.
    const policy = givenTopic("Insurance", "home");
    expect(topicOf("Insurance, 2nd floor", policy)).toBe("home");
    expect(topicOf("Passport", policy)).toBe("papers");
    expect(givenTopic("Anything", undefined)).toBeUndefined();
  });
});

describe("changing one that is over", () => {
  const was: Reminding = { id: "p", title: "Renew the passport", done: true, due: "2026-12-30", remind: { days: 180 } };
  it("a new date or a rhythm opens it again, a new name doesn't", () => {
    expect(reopens(was, { due: "2036-12-01" })).toBe(true);
    expect(reopens(was, { due: "2026-12-30", repeat: { every: "month", interval: 12 } })).toBe(true);
    expect(reopens(was, { due: "2026-12-30" })).toBe(false);
    expect(reopens({ ...was, done: false }, { due: "2036-12-01" })).toBe(false);
  });
});
