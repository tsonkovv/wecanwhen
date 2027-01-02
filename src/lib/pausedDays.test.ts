// The days no streak counts against anybody (WCW-260, WCW-261): with either switch, not only the weeks paused by hand.
import { beforeEach, describe, expect, it, vi } from "vitest";

const box = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) });

const PAUSED = "2027-03-03", LOW = "2027-03-10", LEFT = "2027-03-17", MISSED = "2027-03-24", KEPT = "2027-03-31";
async function days(low: boolean, score: boolean, s: object = { events: [], spaces: [], activity: [] }) {
  vi.resetModules();
  vi.doMock("./domain/lowBatteryFlag", () => ({ LOW_BATTERY: low }));
  vi.doMock("./domain/scoreFlag", () => ({ TOGETHER_SCORE: score }));
  const { pausedDays } = await import("./lowDay");
  return pausedDays({ a: { a: "missed", day: MISSED }, b: { a: "kept", day: KEPT } } as never, s as never).sort();
}

describe("days that never count against a streak", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2027-04-01T12:00:00Z") });
    box.clear();
    box.set("wcw-streak-pause", JSON.stringify([PAUSED]));
    box.set("wcw-low-battery-v1", JSON.stringify({ days: [LOW] }));
    box.set("wcw-plan-days", JSON.stringify({ e: [LEFT, "2027-03-29"] }));
  });
  it("are only the paused weeks with both switched off", async () => expect(await days(false, false)).toEqual([PAUSED]));
  it.each([[true, false], [true, true]])("are also a day taken easy, a week a plan left and an answer that it didn’t (%s, %s)", async (low, score) =>
    expect(await days(low, score)).toEqual([PAUSED, LOW, LEFT, MISSED]));
  it("are, with the score, also the weeks a long plan together still waits in for its answer", async () => {
    const trip = { id: "t", spaceId: "s", start: Date.parse("2027-03-20T09:00:00Z"), end: Date.parse("2027-04-04T18:00:00Z") }, spaces = [{ id: "s", kind: "couple" }, { id: "me", kind: "personal" }];
    expect(await days(false, true, { events: [trip], spaces, activity: [] })).toEqual([PAUSED, LEFT, "2027-03-20", MISSED, "2027-03-27", "2027-04-03"]); // a day of each of its weeks
    expect(await days(false, true, { events: [{ ...trip, spaceId: "me" }], spaces, activity: [] })).toEqual([PAUSED, LEFT, MISSED]);
    expect(await days(true, false, { events: [trip], spaces, activity: [] })).not.toContain("2027-03-20");
  });
  it("know no day taken easy while that is switched off", async () => expect(await days(false, true)).toEqual([PAUSED, LEFT, MISSED]));
});
