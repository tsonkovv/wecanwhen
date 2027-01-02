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

describe("a plan that happened, was noted on this phone alone, and then moved on to a later week", () => {
  const week = 7 * 24 * H;
  /** The note from before answers were everybody's; then the plan moved on, and that evening has passed too. */
  const movedOn = async () => {
    const e = await evening(), day = isoFromMs(e.plan().start - week);
    kept.set("wcw-kept", JSON.stringify({ [e.id]: { a: "kept", day } }));
    return { ...e, day, now: isoFromMs(e.plan().start) };
  };

  it("keeps the earlier week when I answer for the new one", async () => {
    const { answerPlan, keptLog, getState, plan, id, day, now } = await movedOn();
    answerPlan(plan(), "kept");
    expect(keptLog(getState())).toEqual({ [`${id}|${day}`]: { a: "kept", day }, [id]: { a: "kept", day: now } });
  });

  it("keeps it too when that answer is taken back, or is another one", async () => {
    const { answerPlan, takeBackPlan, keptLog, getState, plan, id, day, now } = await movedOn();
    answerPlan(plan(), "moved");
    answerPlan(plan(), "missed");
    expect(keptLog(getState())).toEqual({ [`${id}|${day}`]: { a: "kept", day }, [id]: { a: "missed", day: now } });
    takeBackPlan(plan());
    expect(keptLog(getState())).toEqual({ [`${id}|${day}`]: { a: "kept", day } });
  });

  it("is there once when everybody had that answer already", async () => {
    const { answerPlan, keptLog, getState, plan, id } = await evening(), { replaceState } = await import("./store");
    const moveBy = (ms: number) => replaceState({ ...getState(), events: getState().events.map((e) => (e.id === id ? { ...e, start: e.start + ms, end: e.end + ms } : e)) });
    moveBy(-week);
    answerPlan(plan(), "kept");
    const first = isoFromMs(plan().start);
    moveBy(week);
    // what the note says is what the line says: a line written before the plan's new evening stays true for its own
    replaceState({ ...getState(), activity: getState().activity.map((l) => ({ ...l, at: plan().start - 24 * H })) });
    answerPlan(plan(), "kept");
    expect(Object.values(keptLog(getState())).map((e) => e.day).sort()).toEqual([first, isoFromMs(plan().start)]);
  });

  it("is the same evening when only its day was put right within the week", async () => {
    const { answerPlan } = await evening(), { addDays } = await import("./dates"), { weekDays } = await import("./domain/score");
    const monday = weekDays(isoFromMs(Date.now()))[0];
    kept.set("wcw-kept", JSON.stringify({ q: { a: "kept", day: monday } }));
    answerPlan({ id: "q", start: Date.parse(`${addDays(monday, 1)}T12:00:00`) }, "kept");
    expect(JSON.parse(kept.get("wcw-kept")!)).toEqual({ q: { a: "kept", day: addDays(monday, 1) } });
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

  it("one only this phone has a note about, from before answers were everybody's, is asked about once more", async () => {
    const { keptPlanFor, answerPlan, keptLog, getState, plan, id } = await evening();
    kept.set("wcw-kept", JSON.stringify({ [id]: { a: "kept", day: isoFromMs(plan().start) } }));
    expect(keptLog(getState())[id].a).toBe("kept"); // it counts for my weeks all the while
    expect(keptPlanFor(getState(), Date.now())?.id).toBe(id);
    answerPlan(plan(), "kept");
    expect(keptPlanFor(getState(), Date.now())).toBeNull();
    flag.on = false;
    expect(keptPlanFor(getState(), Date.now())).toBeNull();
  });

  it("where nobody has joined, what this phone noted is the answer: there is nobody to tell once more", async () => {
    const { keptPlanFor, actions, getState, plan, id } = await evening();
    const note = (day: string) => kept.set("wcw-kept", JSON.stringify({ [id]: { a: "kept", day } }));
    const ask = (canJoin: boolean) => keptPlanFor(getState(), Date.now(), undefined, canJoin)?.id;
    note(isoFromMs(plan().start));
    expect([ask(true), ask(false)]).toEqual([undefined, id]);
    // The plan is on another day since: that evening is a new one.
    note(isoFromMs(plan().start - 7 * 24 * H));
    expect(ask(true)).toBe(id);
    // Somebody is there: everybody gets to know, so it is asked for once more.
    note(isoFromMs(plan().start));
    const { replaceState } = await import("./store"), s = getState();
    replaceState({ ...s, spaces: s.spaces.map((x) => ({ ...x, members: x.members.map((m) => (m.name === "Ana" ? { ...m, account: true } : m)) })) });
    expect(ask(true)).toBe(id);
    actions.sayPlan(id, "kept");
    expect(ask(true)).toBeUndefined();
  });

  it("only in the spaces that are asked for", async () => {
    const { keptPlanFor, getState, sp } = await evening();
    expect(keptPlanFor(getState(), Date.now(), (x) => x !== sp.id)).toBeNull();
    expect(keptPlanFor(getState(), Date.now(), (x) => x === sp.id)).not.toBeNull();
  });
});

describe("what comes after a plan that happened", () => {
  it("is called off when the answer was a slip or is another one", async () => {
    const heard: string[] = [];
    vi.stubGlobal("window", { dispatchEvent: (e: CustomEvent) => void heard.push(`${e.type} ${String(e.detail)}`), addEventListener() {}, removeEventListener() {} });
    try {
      const { answerPlan, takeBackPlan, plan } = await evening(), off = () => heard.splice(0).filter((x) => x.startsWith("wcw-pro-trigger-off"));
      answerPlan(plan(), "kept");
      expect(off()).toEqual([]);
      takeBackPlan(plan());
      expect(off()).toEqual(["wcw-pro-trigger-off kept"]);
      answerPlan(plan(), "missed");
      expect(off()).toEqual(["wcw-pro-trigger-off kept"]);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("a tick and its un-tick on phones whose clocks differ", () => {
  it("what I do after somebody else comes after it, also when my clock is behind", async () => {
    const { actions, getState, sp } = await evening();
    const { weekScore } = await import("./domain/score");
    const id = actions.addTask(sp.id, "Post office"), item = actions.addShopping(sp.id, ["Milk"])[0], now = Date.now(), ahead = now + 3 * 60_000;
    const theirs = (list: "tasks" | "shopping", itemId: string, action: "done" | "bought") => ({ id: `x${itemId}`, spaceId: sp.id, list, itemId, title: "x", action, by: sp.members[1].id, at: ahead });
    const { replaceState } = await import("./store"), s = getState();
    replaceState({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: true } : t)), shopping: s.shopping.map((t) => (t.id === item ? { ...t, done: true } : t)), activity: [...s.activity, theirs("tasks", id, "done"), theirs("shopping", item, "bought")] });
    const points = () => weekScore(getState().activity, new Set([sp.id]), isoFromMs(ahead), isoFromMs).total;
    expect(points()).toBe(2);
    actions.toggleTask(id); actions.toggleShopping(item);
    expect(points()).toBe(0);
    // A clock that is hours off is somebody's holiday, not a slip: then my own time stands.
    replaceState({ ...getState(), activity: [{ ...theirs("tasks", id, "done"), at: now + 5 * H }] });
    actions.toggleTask(id);
    expect(getState().activity[getState().activity.length - 1].at).toBeLessThan(now + H);
  });
});

describe("the phone changes hands", () => {
  it("signed out, my weeks and pauses wait for me; the next person has their own", async () => {
    const { pauseWeek, loadKept, loadPaused, loadSkipped, saveKept, setAsideKept, bringBackKept, skip } = await import("./kept");
    const day = isoFromMs(Date.now()), other = isoFromMs(Date.now() - 7 * 24 * H);
    saveKept("p", "kept", day); pauseWeek(day); skip("q");
    kept.set("wcw-plan-days", '{"p":["2027-01-01"]}'); kept.set("wcw-score-seen", "{}");
    setAsideKept("ana");
    expect([loadKept(), loadPaused(), loadSkipped(), kept.get("wcw-plan-days"), kept.get("wcw-score-seen")]).toEqual([{}, [], [], undefined, undefined]);
    bringBackKept("dan");
    expect(loadPaused()).toEqual([]);
    saveKept("d", "kept", other); setAsideKept("dan");
    bringBackKept("ana");
    expect([Object.keys(loadKept()), loadPaused(), loadSkipped(), kept.get("wcw-plan-days")]).toEqual([["p"], [day], ["q"], '{"p":["2027-01-01"]}']);
    bringBackKept("ana"); // once
    expect(Object.keys(loadKept())).toEqual(["p"]);
  });

  it("so do the days I took easy; what can still be taken back stays where it is", async () => {
    const { setAsideKept, bringBackKept } = await import("./kept"), low = () => JSON.parse(kept.get("wcw-low-battery-v1") ?? "null");
    kept.set("wcw-low-battery-v1", JSON.stringify({ days: ["2027-01-05"], back: { who: "ana", plans: [] } }));
    setAsideKept("ana");
    expect(low()).toEqual({ days: [], back: { who: "ana", plans: [] } });
    kept.set("wcw-low-battery-v1", JSON.stringify({ days: ["2027-01-12"] })); // on that phone, signed out
    bringBackKept("ana");
    expect(low()).toEqual({ days: ["2027-01-05", "2027-01-12"] });
    setAsideKept("ana"); bringBackKept("dan");
    expect(low().days).toEqual([]);
  });

  it("what was noted before the first sign-in stays with whoever signs in", async () => {
    const { loadKept, saveKept, setAsideKept, bringBackKept } = await import("./kept"), day = isoFromMs(Date.now());
    saveKept("old", "kept", day); setAsideKept("ana");
    saveKept("new", "kept", day); bringBackKept("ana");
    expect(Object.keys(loadKept()).sort()).toEqual(["new", "old"]);
  });
});

describe("paused weeks", () => {
  it("show in another window at once", async () => {
    const heard: Record<string, (e: { key: string | null }) => void> = {};
    vi.stubGlobal("window", { dispatchEvent() {}, addEventListener: (t: string, f: (e: { key: string | null }) => void) => void (heard[t] = f), removeEventListener: (t: string) => void delete heard[t] });
    try {
      const { watchPause, pauseTurn } = await import("./kept");
      let calls = 0;
      const stop = [watchPause(() => void calls++), watchPause(() => void calls++)], before = pauseTurn();
      heard.storage({ key: "wcw-something-else" });
      expect([calls, pauseTurn()]).toEqual([0, before]);
      heard.storage({ key: "wcw-streak-pause" });
      expect([calls, pauseTurn()]).toEqual([2, before + 1]);
      stop[0]();
      expect(heard.storage).toBeDefined();
      stop[1]();
      expect(heard.storage).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });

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
