import { describe, expect, it } from "vitest";
import { afterGuide, shortTour, compareVersions, newestVersion, parseGuideState, planGuide, tourStarted, unseenNotes, whatsNewSteps, withInstallStep, type ReleaseNote } from "./guide";
import { INSTALL_HOW, INSTALL_STEP, RELEASE_NOTES, TOUR } from "../guideContent";

const h = (title: string) => ({ title, body: "…" });
const notes: ReleaseNote[] = [
  { version: "0.4.0", highlights: [h("a"), h("b")] },
  { version: "0.10.0", highlights: [h("c")] },
  { version: "0.3.6", highlights: [h("d")] },
];

describe("versions", () => {
  it("compares numerically, not as text", () => {
    expect(compareVersions("0.10.0", "0.9.9")).toBeGreaterThan(0);
    expect(compareVersions("v1.2.3", "1.2.3")).toBe(0);
    expect(compareVersions("dev", "0.1.0")).toBeLessThan(0);
  });
  it("lists unseen notes newest first", () => {
    expect(unseenNotes(notes, "0.3.6").map((n) => n.version)).toEqual(["0.10.0", "0.4.0"]);
    expect(unseenNotes(notes, "0.10.0")).toEqual([]);
    expect(newestVersion(notes)).toBe("0.10.0");
  });
});

describe("planGuide", () => {
  it("gives a person who just finished setup the tour", () => {
    expect(planGuide({ state: null, freshUser: true, notes })).toEqual({ kind: "tour" });
  });
  it("doesn't repeat the tour for someone who already took it on this device", () => {
    expect(planGuide({ state: { tourDone: true, seen: "0.10.0" }, freshUser: true, notes })).toBeNull();
  });
  it("gives a device with no record the short tour, never a What's new list (funnel brief 2026-12-19)", () => {
    expect(planGuide({ state: null, freshUser: false, notes })).toEqual({ kind: "tour" });
  });
  it("keeps the tour to 3 cards: install first on a phone, last on a computer", () => {
    const t = (target: string) => ({ target, title: target, body: "" });
    const steps = [{ title: "Welcome", body: "" }, t("nav-today"), t("add"), t("nav-calendar"), t("nav-spaces"), t("nav-you")];
    const install = { install: true, title: "Install", body: "" };
    expect(shortTour([install, ...steps]).map((s) => s.title)).toEqual(["Install", "nav-today", "add"]);
    expect(shortTour([...steps, install]).map((s) => s.title)).toEqual(["nav-today", "add", "Install"]);
    expect(shortTour(steps).map((s) => s.title)).toEqual(["nav-today", "add", "nav-calendar"]);
    expect(shortTour(steps)).toHaveLength(3);
  });
  it("shows every release since the last one seen, then nothing", () => {
    const p = planGuide({ state: { tourDone: true, seen: "0.3.6" }, freshUser: false, notes });
    expect(p?.kind === "whatsNew" && p.notes.map((n) => n.version)).toEqual(["0.10.0", "0.4.0"]);
    const after = afterGuide({ tourDone: true, seen: "0.3.6" }, "whatsNew", notes);
    expect(planGuide({ state: after, freshUser: false, notes })).toBeNull();
  });
  it("finishing or skipping the tour also counts the current highlights as seen", () => {
    expect(afterGuide(null, "tour", notes)).toEqual({ tourDone: true, seen: "0.10.0" });
  });
  it("a new user who closes the app mid-tour gets the tour again, not a list of old releases", () => {
    const started = tourStarted(null, notes);
    expect(started).toEqual({ tourDone: false, seen: "0.10.0" });
    expect(planGuide({ state: started, freshUser: false, notes })).toEqual({ kind: "tour" });
    expect(planGuide({ state: afterGuide(started, "tour", notes), freshUser: false, notes })).toBeNull();
  });
  it("starting a replayed tour never forgets that the tour was done", () => {
    expect(tourStarted({ tourDone: true, seen: "0.3.6" }, notes)).toEqual({ tourDone: true, seen: "0.10.0" });
  });
  it("never moves the seen version backwards (after a rollback)", () => {
    expect(afterGuide({ tourDone: true, seen: "1.0.0" }, "whatsNew", notes).seen).toBe("1.0.0");
  });
});

describe("stored state and steps", () => {
  it("reads garbage as no state", () => {
    expect(parseGuideState(null)).toBeNull();
    expect(parseGuideState("{oops")).toBeNull();
    expect(parseGuideState('{"tourDone":true,"seen":"0.4.0"}')).toEqual({ tourDone: true, seen: "0.4.0" });
    // Only an explicit false means "tour still open"; older stored shapes count as done.
    expect(parseGuideState('{"seen":"0.4.0"}')).toEqual({ tourDone: true, seen: "0.4.0" });
  });
  it("caps a long absence at a short walkthrough", () => {
    expect(whatsNewSteps(unseenNotes(notes, null), { max: 2 }).map((s) => s.title)).toEqual(["c", "a"]);
  });
  it("leaves out a part of the app you switched off", () => {
    const news: ReleaseNote[] = [{ version: "0.6.0", highlights: [h("settings"), { ...h("budget"), feature: "expenses" }, h("streak")] }];
    expect(whatsNewSteps(news, { uses: (f) => f !== "expenses" }).map((s) => s.title)).toEqual(["settings", "streak"]);
    expect(whatsNewSteps(news, { uses: () => true })).toHaveLength(3);
  });
  it("shows nothing for a release that is only about parts you switched off", () => {
    const news: ReleaseNote[] = [
      { version: "0.7.0", highlights: [{ ...h("goals"), feature: "expenses" }] },
      { version: "0.6.0", highlights: [h("settings"), { ...h("budget"), feature: "expenses" }] },
    ];
    const uses = (f: string) => f !== "expenses";
    const state = { tourDone: true, seen: "0.6.0" };
    expect(unseenNotes(news, null, uses).map((n) => n.version)).toEqual(["0.6.0"]);
    expect(planGuide({ state, freshUser: false, notes: news, uses })).toBeNull();
    expect(planGuide({ state, freshUser: false, notes: news })).toEqual({ kind: "whatsNew", notes: news.slice(0, 1) });
  });

  it("says nothing of what is only there with somebody else, until somebody has joined", () => {
    const news: ReleaseNote[] = [{ version: "0.9.0", highlights: [{ ...h("together"), company: true }, h("easy")] }];
    const titles = (uses: (f: string) => boolean) => whatsNewSteps(news, { uses }).map((x) => x.title);
    expect(titles((f) => f !== "company")).toEqual(["easy"]);
    expect(titles(() => true)).toEqual(["together", "easy"]);
    const card = RELEASE_NOTES.flatMap((n) => n.highlights).find((x) => x.target === "day-together");
    if (card) expect(card.company).toBe(true);
  });
});

describe("content", () => {
  it("has release notes with real versions, newest first, and short cards", () => {
    const vs = RELEASE_NOTES.map((n) => n.version);
    vs.forEach((v) => expect(v).toMatch(/^\d+\.\d+\.\d+$/));
    expect([...vs].sort((a, b) => compareVersions(b, a))).toEqual(vs);
    expect(new Set(vs).size).toBe(vs.length);
    for (const s of [...TOUR, INSTALL_STEP, ...RELEASE_NOTES.flatMap((n) => n.highlights)]) {
      expect(s.title.length).toBeLessThanOrEqual(40);
      expect(s.body.length).toBeLessThanOrEqual(140);
    }
  });
});

describe("install step (WCW-048)", () => {
  const steps = [h("a"), h("b")];
  const install = { ...h("install"), install: true };
  it("opens the tour with the install card on phones, right after sign-up (WCW-131)", () => {
    for (const platform of ["ios", "ios-inapp", "android"] as const) {
      expect(withInstallStep(steps, install, { standalone: false, platform, canPrompt: false })).toEqual([install, ...steps]);
    }
    expect(withInstallStep(steps, install, { standalone: false, platform: "android", canPrompt: true })[0]).toBe(install);
  });
  it("leaves it out once installed", () => {
    expect(withInstallStep(steps, install, { standalone: true, platform: "android", canPrompt: true })).toEqual(steps);
  });
  it("shows it on a computer only when the browser can install", () => {
    expect(withInstallStep(steps, install, { standalone: false, platform: "desktop", canPrompt: false })).toEqual(steps);
    expect(withInstallStep(steps, install, { standalone: false, platform: "desktop", canPrompt: true }).at(-1)).toBe(install);
  });
  it("keeps the steps short", () => {
    for (const how of Object.values(INSTALL_HOW)) {
      expect(how.length).toBeGreaterThan(0);
      expect(how.length).toBeLessThanOrEqual(3);
      how.forEach((l) => expect(l.length).toBeLessThanOrEqual(80));
    }
  });
});
