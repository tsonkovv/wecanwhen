import { describe, expect, it } from "vitest";
import { nudgeText, payBackText } from "./shareText";

describe("nudgeText, English", () => {
  it("names people naturally", () => {
    expect(nudgeText("Dinner?", ["Mia"])).toBe("Mia, still need your vote on “Dinner?”. Open WeCanWhen to vote.");
    expect(nudgeText("Dinner?", ["Mia", "Sam", "Alex"], "Thu 18 Dec")).toBe(
      "Mia, Sam and Alex, still need your vote on “Dinner?”. Voting closes Thu 18 Dec. Open WeCanWhen to vote.",
    );
  });
  it("reads well with no names and a past date", () => {
    expect(nudgeText("  Dinner\n out? ", [], "Mon 15 Dec", true)).toBe(
      "Still need your vote on “Dinner out?”. Voting was meant to close Mon 15 Dec: last chance. Open WeCanWhen to vote.",
    );
  });
});

describe("payBackText, English", () => {
  it("says the part and the latest cost", () => {
    expect(payBackText({ space: "Home", amount: "273,50 Kč", latest: "Pizza night" })).toBe("Home: your part comes to 273,50 Kč (latest: Pizza night). Mark it paid in WeCanWhen once you've sent it.");
    expect(payBackText({ space: "Home", amount: "€5" })).toBe("Home: your part comes to €5. Mark it paid in WeCanWhen once you've sent it.");
  });
});
