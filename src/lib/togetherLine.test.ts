import { describe, expect, it } from "vitest";
import { togetherLine } from "./togetherLine";

// Local wall-clock instants, so the test holds in any time zone.
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const now = at(15, 10); // Tuesday 15 Dec 2026, 10:00
const win = (d: number, h: number, hours = 2) => ({ start: at(d, h), end: at(d, h + hours) });

describe("togetherLine", () => {
  it("names one partner and says tonight", () => {
    expect(togetherLine(["Mia"], win(15, 19), now)).toBe("You and Mia are both free tonight.");
  });
  it("lists two others, counts bigger groups", () => {
    expect(togetherLine(["Mia", "Sam"], win(15, 13), now)).toBe("You, Mia and Sam are all free this afternoon.");
    expect(togetherLine(["Mia", "Sam", "Jo"], win(15, 11), now)).toBe("All 4 of you are free later today.");
  });
  it("says right now while the window is running", () => {
    expect(togetherLine(["Mia"], { start: at(15, 9), end: at(15, 12) }, now)).toBe("You and Mia are both free right now.");
  });
  it("tomorrow and later this week", () => {
    expect(togetherLine(["Mia"], win(16, 18), now)).toBe("You and Mia are both free tomorrow evening.");
    expect(togetherLine(["Mia"], win(16, 9), now)).toBe("You and Mia are both free tomorrow.");
    const sat = new Date(at(19, 10)).toLocaleDateString(undefined, { weekday: "long" });
    expect(togetherLine(["Mia"], win(19, 10), now)).toBe(`You and Mia are both free on ${sat}.`);
    expect(togetherLine(["Mia"], win(19, 20), now)).toBe(`You and Mia are both free ${sat} evening.`);
  });
  it("stays quiet when there is nothing worth saying", () => {
    expect(togetherLine([], win(15, 19), now)).toBeNull();
    expect(togetherLine(["Mia"], win(23, 19), now)).toBeNull(); // more than a week out
    expect(togetherLine(["Mia"], { start: at(15, 7), end: at(15, 9) }, now)).toBeNull(); // over
  });
});
