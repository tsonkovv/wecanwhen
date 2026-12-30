process.env.TZ = "Europe/Prague";
import { describe, expect, it } from "vitest";
import { bigLine, namesOf, weekAlt, weekFileName, weekShareText, WEEK_LINK } from "./weekCardText";
import type { WeekPicture } from "./weekPicture";
import { weekDays } from "./dates";

const p = (over: Partial<WeekPicture> = {}): WeekPicture => ({ days: weekDays("2026-12-28"), free: [], busy: [], freeDays: [], over: 0, shifts: [], plans: [], isEmpty: false, hasMineUnder: false, silent: [], ...over });
const pizza = { id: "a", title: "Pizza", col: 2 }, film = { id: "b", title: "Film", col: 5 };

describe("the big line of the week's picture", () => {
  it("names the days that are free together, still so where there are shifts", () => {
    expect(bigLine(p({ freeDays: [2, 5] }))).toEqual({ label: "Free together", days: [2, 5] });
    expect(bigLine(p({ freeDays: [2, 5], shifts: [{ kind: "night", count: 3 }] }))).toEqual({ label: "Still free together", days: [2, 5] });
  });
  it("is about the plans that are ahead where no free time is left", () => {
    expect(bigLine(p({ plans: [pizza, film, { ...film, id: "c" }] }))).toEqual({ label: "Plans together", days: [2, 5] });
    expect(bigLine(p({ plans: [pizza, film], over: 3 }))).toEqual({ label: "Plans together", days: [5] });
  });
  it("never says that there is no time", () => {
    expect(bigLine(p({ shifts: [{ kind: "night", count: 3 }] }))).toBeNull();
    expect(bigLine(p({ plans: [pizza], over: 3 }))).toBeNull();
  });
  it("says every day once for all seven", () => {
    expect(namesOf(p(), [0, 1, 2, 3, 4, 5, 6], "short")).toBe("Every day");
    expect(namesOf(p(), [2, 5, 6], "short")).toBe("Wed, Sat, and Sun");
    expect(namesOf(p(), [2, 5], "long")).toBe("Wednesday and Saturday");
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
      .toBe("Our week, Dec 28 – Jan 3. Early shifts: 1. Night shifts: 3. Still free together: Wednesday and Saturday. Saturday: Film.");
  });
});
