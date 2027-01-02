import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as server from "../../../supabase/functions/_shared/notify";
import { actionDue, DAILY_CAP, NOTIFY_TYPES, nextSleep, openTypes, sameQuiet, SLEEP_AWARE_FREE, sleepQuietDays, withoutTag, type Clock } from "./notifyCentre";

// A fixed UTC clock, so the test is the same in any time zone.
const H = 3_600_000;
const utc: Clock = {
  hourOf: (ms) => new Date(ms).getUTCHours() + new Date(ms).getUTCMinutes() / 60,
  dayOf: (ms) => new Date(ms).toISOString().slice(0, 10),
  hhmmOf: (ms) => new Date(ms).toISOString().slice(11, 16),
  nextMidnight: (ms) => Math.floor(ms / 86_400_000) * 86_400_000 + 86_400_000,
};
const t = (s: string) => Date.parse(`${s}Z`);

describe("app and server agree", () => {
  it("same types, cap and free switch", () => {
    expect([...NOTIFY_TYPES]).toEqual([...server.NOTIFY_TYPES]);
    // The service worker keeps its own list for the "Turn these off" button.
    const sw = /const NOTIFY_TYPES = (\[.*?\]);/.exec(readFileSync("public/sw.js", "utf8"))![1];
    expect(JSON.parse(sw)).toEqual([...server.NOTIFY_TYPES]);
    expect(DAILY_CAP).toBe(server.DAILY_CAP);
    expect(SLEEP_AWARE_FREE).toBe(server.SLEEP_AWARE_FREE);
  });
});

describe("follow my sleep", () => {
  it("quiet for 7 h after a night shift ends", () => {
    const q = sleepQuietDays([{ start: t("2026-12-21T20:00"), end: t("2026-12-22T08:00"), status: "busy" }], utc, t("2026-12-21T00:00"));
    expect(q).toEqual({ "2026-12-22": [["08:00", "15:00"]] });
  });
  it("splits at midnight and ignores day shifts and free time", () => {
    const q = sleepQuietDays([
      { start: t("2026-12-21T14:00"), end: t("2026-12-22T03:30"), status: "busy" }, // ends 03:30 → 03:30–10:30
      { start: t("2026-12-23T08:00"), end: t("2026-12-23T16:00"), status: "busy" }, // day shift
      { start: t("2026-12-24T20:00"), end: t("2026-12-25T06:00"), status: "free" },
    ], utc, t("2026-12-21T00:00"));
    expect(q).toEqual({ "2026-12-22": [["03:30", "10:30"]] });
    const late = sleepQuietDays([{ start: t("2026-12-21T10:00"), end: t("2026-12-21T20:00"), status: "busy" }], utc, t("2026-12-21T00:00"));
    expect(late).toEqual({}); // doesn't cross 03:00: not a night shift
    const wrap = sleepQuietDays([{ start: t("2026-12-21T03:00"), end: t("2026-12-21T18:30"), status: "busy" }], utc, t("2026-12-21T00:00"));
    expect(wrap).toEqual({ "2026-12-21": [["18:30", "24:00"]], "2026-12-22": [["00:00", "01:30"]] });
  });
  it("only the next two weeks", () => {
    const q = sleepQuietDays([{ start: t("2027-01-20T20:00"), end: t("2027-01-21T08:00"), status: "busy" }], utc, t("2026-12-21T00:00"));
    expect(q).toEqual({});
  });
  it("names the next stretch", () => {
    const q = { "2026-12-22": [["08:00", "15:00"]] as [string, string][], "2026-12-20": [["08:00", "15:00"]] as [string, string][] };
    expect(nextSleep(q, "2026-12-21", "12:00")).toEqual({ day: "2026-12-22", from: "08:00", to: "15:00" });
    expect(nextSleep(q, "2026-12-22", "16:00")).toBeNull();
    expect(sameQuiet(q, { "2026-12-20": q["2026-12-20"], "2026-12-22": q["2026-12-22"] })).toBe(true);
    expect(sameQuiet(null, {})).toBe(true);
  });
});

describe("opens and actions", () => {
  it("reads and strips the tag", () => {
    expect(openTypes("?s=1&wcwn=polls,nope,polls")).toEqual(["polls"]);
    expect(openTypes("?s=1")).toEqual([]);
    expect(withoutTag("/app/spaces", "?s=1&wcwn=polls", "#p")).toBe("/app/spaces?s=1#p");
    expect(withoutTag("/app", "?wcwn=plans", "")).toBe("/app");
  });
  it("an action counts only within 15 minutes of the open", () => {
    expect(actionDue({ types: ["polls"], at: 0 }, 14 * 60_000)).toEqual(["polls"]);
    expect(actionDue({ types: ["polls"], at: 0 }, 16 * 60_000)).toEqual([]);
    expect(actionDue(null, 0)).toEqual([]);
    void H;
  });
});
