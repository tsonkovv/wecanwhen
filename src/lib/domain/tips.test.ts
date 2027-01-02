import { describe, expect, it } from "vitest";
import { TIPS as WRITTEN } from "../tipContent";
import { EMPTY_TIPS, markSeen, markTried, parseTipState, pickTip, replayAll, startSteps, TIP_GAP_MS, triedCount, type TipContext, type TipDef } from "./tips";

const T = (id: string, extra: Partial<TipDef> = {}): TipDef => ({ id, at: `#${id}`, title: id, body: id, done: id, ...extra });
const TIPS = [T("hold"), T("swipe", { touchOnly: true, after: ["hold"] }), T("type", { englishOnly: true, on: "/app/add" }), T("paint", { on: "/app/paint" })];
const ctx = (over: Partial<TipContext> = {}): TipContext => ({ path: "/app", touch: true, english: true, now: 10 * TIP_GAP_MS, onScreen: () => true, ...over });

describe("pickTip", () => {
  it("shows the first tip whose target is on screen", () => {
    expect(pickTip(TIPS, EMPTY_TIPS, ctx())?.id).toBe("hold");
    expect(pickTip(TIPS, EMPTY_TIPS, ctx({ onScreen: (s) => s === "#paint", path: "/app/paint" }))?.id).toBe("paint");
  });
  it("never shows a tip for something already tried, even before its tip showed", () => {
    expect(pickTip(TIPS, markTried(EMPTY_TIPS, "hold"), ctx())?.id).toBe("swipe");
  });
  it("shows each tip once", () => {
    const s = markSeen(EMPTY_TIPS, "hold", 0);
    expect(pickTip(TIPS, s, ctx())?.id).toBe("swipe");
  });
  it("waits for a tip's prerequisite", () => {
    expect(pickTip(TIPS, EMPTY_TIPS, ctx({ onScreen: (s) => s === "#swipe" }))).toBeNull();
  });
  it("keeps 90 seconds between tips", () => {
    const s = markSeen(EMPTY_TIPS, "hold", 1000);
    expect(pickTip(TIPS, s, ctx({ now: 1000 + TIP_GAP_MS - 1 }))).toBeNull();
    expect(pickTip(TIPS, s, ctx({ now: 1000 + TIP_GAP_MS }))?.id).toBe("swipe");
  });
  it("skips finger-only tips with a mouse, English-only tips in other languages, and other pages", () => {
    const s = markSeen(EMPTY_TIPS, "hold", 0);
    expect(pickTip(TIPS, s, ctx({ touch: false }))).toBeNull();
    expect(pickTip(TIPS, markSeen(s, "swipe", 0), ctx({ path: "/app/add", english: false }))).toBeNull();
    expect(pickTip(TIPS, markSeen(s, "swipe", 0), ctx({ path: "/app/add" }))?.id).toBe("type");
  });
  it("is silent when switched off", () => {
    expect(pickTip(TIPS, { ...EMPTY_TIPS, off: true }, ctx())).toBeNull();
  });
});

describe("tip state", () => {
  it("parses junk safely", () => {
    expect(parseTipState(null)).toEqual(EMPTY_TIPS);
    expect(parseTipState("{")).toEqual(EMPTY_TIPS);
    expect(parseTipState(JSON.stringify({ seen: ["a", 3], tried: "x", lastAt: "y", off: 1 }))).toEqual({ seen: ["a"], tried: [], lastAt: 0, off: false });
  });
  it("show again clears seen and the switch but keeps what was tried", () => {
    const s = replayAll({ seen: ["hold"], tried: ["swipe"], lastAt: 5, off: true });
    expect(s).toEqual({ seen: [], tried: ["swipe"], lastAt: 0, off: false });
  });
  it("counts tried tips that fit the device", () => {
    const s = markTried(markTried(EMPTY_TIPS, "hold"), "swipe");
    expect(triedCount(TIPS, s, { touch: false, english: true })).toEqual({ tried: 1, total: 3 });
    expect(triedCount(TIPS, s, { touch: true, english: false })).toEqual({ tried: 2, total: 3 });
  });
});

describe("startSteps", () => {
  it("ticks each step from the person's own data", () => {
    expect(startSteps({ marked: 0, plans: 0, joined: false, listed: 0 }).filter((s) => s.done)).toEqual([]);
    expect(startSteps({ marked: 3, plans: 1, joined: false, listed: 2 }).map((s) => s.done)).toEqual([true, false, true, true]);
  });
});

describe("the tips as written", () => {
  it("each one that lives on one screen names it, so no two read the same on the Tips page", () => {
    for (const t of WRITTEN.filter((x) => x.on)) expect(t.place, t.id).toBeTruthy();
    const read = WRITTEN.map((t) => `${t.place ?? ""} · ${t.title}`);
    expect(new Set(read).size, read.join("; ")).toBe(read.length);
  });
});
