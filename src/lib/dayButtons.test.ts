import { describe, expect, it } from "vitest";
import { DAY_IDEAS, rankDayButtons, withUse } from "./dayButtons";
import { STARTER_STAMPS, type Stamp } from "./paint";

const NOW = Date.UTC(2026, 11, 16, 12);
const DAY = 86400000;

describe("day buttons", () => {
  it("a new person sees everyday ideas first, Paint's shift starters after", () => {
    const r = rankDayButtons(STARTER_STAMPS, {}, NOW);
    expect(r[0].id).toBe("idea-tonight");
    expect(r[1].id).toBe("idea-gym");
    expect(r.slice(-4).map((s) => s.id)).toEqual(["early", "late", "night", "off"]);
  });
  it("an idea the person already has a button for isn't offered twice", () => {
    // Paint's Off is 08–22 free, the same hours as Free all day.
    expect(rankDayButtons(STARTER_STAMPS, {}, NOW).some((s) => s.id === "idea-day-off")).toBe(false);
  });
  it("used buttons lead, most used and most recent first", () => {
    const mine: Stamp[] = [...STARTER_STAMPS, { id: "yoga", name: "Yoga", status: "busy", from: "07:00", to: "08:00", hue: "pink" }];
    let uses = withUse({}, "late", NOW - 40 * DAY);
    uses = withUse(uses, "late", NOW - 40 * DAY);
    uses = withUse(uses, "yoga", NOW - DAY);
    uses = withUse(uses, "yoga", NOW);
    expect(rankDayButtons(mine, uses, NOW).slice(0, 2).map((s) => s.id)).toEqual(["yoga", "late"]);
  });
  it("ideas are whole, real stamps", () => {
    for (const i of DAY_IDEAS) expect(i.from).toMatch(/^\d\d:\d\d$/);
  });
});
