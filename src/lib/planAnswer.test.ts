import { beforeEach, describe, expect, it, vi } from "vitest";
import { isoFromMs } from "./dates";

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("./domain/scoreFlag", () => ({ get TOGETHER_SCORE() { return flag.on; } }));

const H = 3_600_000;
const kept = new Map<string, string>();
beforeEach(() => {
  flag.on = true;
  kept.clear();
  vi.resetModules();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});

/** A space with somebody else in it, and one plan that ended `ago` hours ago. */
async function evening(ago = 2) {
  const { actions, getState } = await import("./store");
  const answers = await import("./planAnswer");
  actions.completeOnboarding("Alex", { name: "Home", kind: "household", people: ["Ana"] });
  const sp = getState().spaces.find((x) => x.name === "Home")!, start = Date.now() - (ago + 1) * H;
  const id = actions.addEvent({ spaceId: sp.id, title: "Dinner", start, end: start + H, allDay: false });
  const plan = () => getState().events.find((e) => e.id === id)!;
  return { actions, getState, ...answers, sp, id, plan };
}
const lines = (s: { activity: { list: string; action: string }[] }) => s.activity.filter((a) => a.list === "plans").map((a) => a.action);

describe("one answer about a plan (WCW-261)", () => {
  it("goes into the history everybody has, and into this phone's own notes in case the switch goes off", async () => {
    const { answerPlan, keptLog, getState, plan, id } = await evening();
    const log = answerPlan(plan(), "kept"), day = isoFromMs(plan().start);
    expect(lines(getState())).toEqual(["kept"]);
    expect(log).toEqual({ [id]: { a: "kept", day } });
    expect(keptLog(getState())).toEqual(log);
    expect(JSON.parse(kept.get("wcw-kept")!)).toEqual({ [id]: { a: "kept", day } });
  });

  it("switched off it is this phone's note and nothing else", async () => {
    flag.on = false;
    const { answerPlan, getState, plan, id } = await evening();
    expect(Object.keys(answerPlan(plan(), "kept"))).toEqual([id]);
    expect(lines(getState())).toEqual([]);
  });

  it("can be taken back, to nothing or to what was said before", async () => {
    const { answerPlan, takeBackPlan, keptLog, getState, plan, id } = await evening();
    answerPlan(plan(), "kept");
    expect(takeBackPlan(plan())).toEqual({});
    expect(kept.get("wcw-kept") ?? "{}").toBe("{}");
    answerPlan(plan(), "moved");
    answerPlan(plan(), "kept");
    takeBackPlan(plan(), "moved");
    expect(keptLog(getState())[id].a).toBe("moved");
  });
});

describe("which plan is asked about", () => {
  it("one that passed, until somebody has said something, whoever it was", async () => {
    const { keptPlanFor, actions, getState, id } = await evening();
    expect(keptPlanFor(getState(), Date.now())?.id).toBe(id);
    actions.sayPlan(id, "moved");
    expect(keptPlanFor(getState(), Date.now())).toBeNull();
  });

  it("not one I said I can't come to, unless the switch is off", async () => {
    const { keptPlanFor, actions, getState, id } = await evening();
    actions.answerEvent(id, "no");
    expect(keptPlanFor(getState(), Date.now())).toBeNull();
    flag.on = false;
    expect(keptPlanFor(getState(), Date.now())?.id).toBe(id);
  });

  it("only in the spaces that are asked for", async () => {
    const { keptPlanFor, getState, sp } = await evening();
    expect(keptPlanFor(getState(), Date.now(), (x) => x !== sp.id)).toBeNull();
    expect(keptPlanFor(getState(), Date.now(), (x) => x === sp.id)).not.toBeNull();
  });
});

describe("paused weeks", () => {
  it("go on again when I say so", async () => {
    const { pauseWeek, resumeWeek, loadPaused } = await import("./kept");
    const day = isoFromMs(Date.now()), last = isoFromMs(Date.now() - 7 * 24 * H);
    pauseWeek(last); pauseWeek(day);
    expect(resumeWeek(day)).toEqual([last]);
    expect(loadPaused()).toEqual([last]);
  });

  it("starting over leaves none of my answers and pauses on the phone", async () => {
    const { answerPlan, actions, plan } = await evening();
    const { pauseWeek, skip } = await import("./kept");
    answerPlan(plan(), "kept"); pauseWeek(isoFromMs(Date.now())); skip("x");
    actions.resetAll();
    expect([...kept.keys()].filter((k) => /kept|streak/.test(k))).toEqual([]);
  });
});
