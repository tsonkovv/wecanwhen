import { afterEach, describe, expect, it } from "vitest";
import { hasPro } from "./pro";
import { setProSpaces } from "./proSpaces";
import { resetProTrial, setExperimentState } from "./proTrial";
import { canAddDetails } from "./taskPro";
import { timelineUnlocked } from "./timeline";

const DAY = 86_400_000;
const base = { enabled: true, variant: "trial" as const, trial_days: 7, paid_pro: false, can_start_trial: false };
const trial = (id: string, fromDays: number, toDays: number) => {
  const now = Date.now();
  setExperimentState({ ...base, space_id: id, trial: { started_at: new Date(now + fromDays * DAY).toISOString(), ends_at: new Date(now + toDays * DAY).toISOString(), active: toDays > 0 } });
};

describe("the one Pro check (T-039)", () => {
  afterEach(() => { setProSpaces([]); resetProTrial(); });

  it("free: no Pro", () => {
    expect(hasPro("a")).toBe(false);
    expect(hasPro(null)).toBe(false);
    expect(timelineUnlocked("a", hasPro, false)).toBe(false);
  });
  it("paid: Pro", () => {
    setProSpaces(["a"]);
    expect(hasPro("a")).toBe(true);
    expect(hasPro("b")).toBe(false);
  });
  it("free trial running: Pro, everywhere that asks", () => {
    trial("a", -1, 6);
    expect(hasPro("a")).toBe(true);
    expect(timelineUnlocked("a", hasPro, false)).toBe(true);
  });
  it("trial ended: no Pro, data untouched", () => {
    trial("a", -10, -3);
    expect(hasPro("a")).toBe(false);
  });
  it("lapsed or past due beyond grace: the server drops the space, so no Pro", () => {
    setProSpaces(["a"]);
    setProSpaces([]);
    expect(hasPro("a")).toBe(false);
  });
  it("to-do details: any of my spaces with Pro unlocks them", () => {
    expect(canAddDetails("home", ["home", "crew"], new Set(["crew"]), false)).toBe(true);
    expect(canAddDetails("home", ["home"], new Set(), false)).toBe(false);
  });
});
