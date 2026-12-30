process.env.TZ = "Europe/Prague";
import { describe, expect, it, vi } from "vitest";
import { bigLine, namesOf, shiftWord, titlesOn, weekAlt, weekFileName, weekShareText, WEEK_LINK } from "./weekCardText";
import type { WeekPicture } from "./weekPicture";
import { weekDays } from "./dates";
import { syncLang } from "./i18n";

const p = (over: Partial<WeekPicture> = {}): WeekPicture => ({ days: weekDays("2026-12-28"), free: [], busy: [], freeDays: [], over: 0, shifts: [], plans: [], isEmpty: false, hasMineUnder: false, silent: [], ...over });
const pizza = { id: "a", title: "Pizza", col: 2, last: 2, isOver: false }, film = { id: "b", title: "Film", col: 5, last: 5, isOver: false };

describe("the big line of the week's picture", () => {
  it("names the days that are free together, still so where there are shifts", () => {
    expect(bigLine(p({ freeDays: [2, 5] }))).toEqual({ label: "Free together", days: [2, 5], isFree: true });
    expect(bigLine(p({ freeDays: [2, 5], shifts: [{ kind: "night", count: 3 }] }))).toEqual({ label: "Still free together", days: [2, 5], isFree: true });
  });
  it("is about the plans that are ahead where no free time is left", () => {
    expect(bigLine(p({ plans: [pizza, film, { ...film, id: "c" }] }))).toEqual({ label: "Plans together", days: [2, 5], isFree: false });
    expect(bigLine(p({ plans: [{ ...pizza, isOver: true }, film], over: 3 }))).toEqual({ label: "Plans together", days: [5], isFree: false });
    expect(bigLine(p({ plans: [{ ...pizza, last: 4 }], over: 3 }))).toEqual({ label: "Plans together", days: [3, 4], isFree: false }); // still away
  });
  it("never says that there is no time", () => {
    expect(bigLine(p({ shifts: [{ kind: "night", count: 3 }] }))).toBeNull();
    expect(bigLine(p({ plans: [{ ...film, isOver: true }], over: 5 }))).toBeNull(); // it was at noon today
  });
  it("says every day once for all seven", () => {
    expect(namesOf(p(), [0, 1, 2, 3, 4, 5, 6], "short")).toBe("Every day");
    expect(namesOf(p(), [2, 5, 6], "short")).toBe("Wed, Sat, and\u00a0Sun"); // the last two stay on one line
    expect(namesOf(p(), [2, 5], "long")).toBe("Wednesday and\u00a0Saturday");
  });
  it("one shift is one shift", () => {
    expect([1, 2].map((n) => shiftWord("night", n))).toEqual(["Night shift", "Night shifts"]);
  });
});

describe("the plans that are written on it", () => {
  const over = { id: "o", title: "Swimming", col: 0, last: 0, isOver: true };
  it("where not all fit, those still ahead come first, and they stand in their order", () => {
    expect(titlesOn([over, pizza, film], ["o", "a", "b"], 3).map((x) => x.id)).toEqual(["o", "a", "b"]);
    expect(titlesOn([over, pizza, film], ["o", "a", "b"], 2).map((x) => x.id)).toEqual(["a", "b"]);
    expect(titlesOn([over, pizza, film], ["o", "b"], 4).map((x) => x.id)).toEqual(["o", "b"]);
  });
});

describe("what goes with it", () => {
  it("is a line with a link, and a file that says what it is", () => {
    expect(weekShareText()).toBe("Our week. When are you all free? wecanwhen.app/?s=card");
    expect(WEEK_LINK).toBe("https://wecanwhen.app/?s=card");
    expect(weekFileName(p())).toBe("Our week, Dec 28 – Jan 3");
  });
  it("says the same to somebody who can't see it, and only the plans that are written on it", () => {
    expect(weekAlt(p({ freeDays: [2, 5], shifts: [{ kind: "early", count: 1 }, { kind: "night", count: 3 }], plans: [pizza, film] }), ["b"]))
      .toBe("Our week, Dec 28 – Jan 3. Early shift: 1. Night shifts: 3. Still free together: Wednesday and Saturday. Saturday: Film.");
  });
  it("ends a sentence once, also after a date that ends in a full stop, and writes days small where the language does", async () => {
    vi.stubGlobal("navigator", { language: "cs-CZ", languages: ["cs-CZ"] });
    await syncLang();
    const alt = weekAlt(p({ freeDays: [2, 5], shifts: [{ kind: "night", count: 3 }] }), []);
    vi.unstubAllGlobals();
    await syncLang();
    expect(alt.replace(/\s/g, " ")).toBe("Náš týden, 28. 12. – 3. 1. Noční směny: 3. I tak volno spolu: středa a sobota.");
  });
});
