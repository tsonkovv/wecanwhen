import { describe, expect, it } from "vitest";
import { backFrom, visit, type Stop } from "./trail";

const walk = (...at: string[]) => at.reduce<Stop[]>((t, a) => visit(t, a), []);
const names = (t: Stop[]) => t.map((s) => s.at);

describe("the way back", () => {
  it("names the screen you came from, not the tab this one lives under", () => {
    const t = walk("/app");
    expect(backFrom(t, "/app/find-time").at).toBe("/app");
    expect(backFrom(walk("/app/calendar"), "/app/find-time").at).toBe("/app/calendar");
  });
  it("answers the same before and after the screen is on the trail", () => {
    expect(backFrom(walk("/app", "/app/find-time"), "/app/find-time").at).toBe("/app");
  });
  it("keeps the whole address, so a space opens on the tab you left", () => {
    const t = walk("/app/spaces", "/app/space?id=home&tab=money");
    expect(backFrom(t, "/app/find-time").at).toBe("/app/space?id=home&tab=money");
  });
  it("walks back out the way you walked in", () => {
    let t = walk("/app", "/app/find-time", "/app/paint");
    expect(backFrom(t, "/app/paint").at).toBe("/app/find-time");
    t = visit(t, "/app/find-time");
    expect(names(t)).toEqual(["/app", "/app/find-time"]);
    expect(backFrom(t, "/app/find-time").at).toBe("/app");
  });
  it("starts over at a tab", () => {
    expect(names(walk("/app", "/app/find-time", "/app/spaces", "/app/space?id=home"))).toEqual(["/app/spaces", "/app/space?id=home"]);
    expect(names(walk("/app/spaces", "/app/space?id=home", "/app/budget"))).toEqual(["/app/budget"]);
  });
  it("walks out of the settings one screen at a time", () => {
    const t = walk("/app", "/app/you", "/app/settings");
    expect(names(t)).toEqual(["/app", "/app/you", "/app/settings"]);
    expect(backFrom(t, "/app/settings").at).toBe("/app/you");
    expect(backFrom(visit(t, "/app/you"), "/app/you").at).toBe("/app");
  });
  it("falls back to the screen this one lives under after a link or a reload", () => {
    expect(backFrom([], "/app/settings").at).toBe("/app/you");
    expect(backFrom([], "/app/you").at).toBe("/app");
    expect(backFrom(walk("/app/paint"), "/app/paint").at).toBe("/app/calendar");
    expect(backFrom([], "/app/something-new").at).toBe("/app");
  });
  it("or to somewhere nearer the screen knows, but never instead of where you came from", () => {
    expect(backFrom([], "/app/meals", "/app/space?id=home").at).toBe("/app/space?id=home");
    expect(backFrom(walk("/app"), "/app/meals", "/app/space?id=home").at).toBe("/app");
  });
  it("copes with slashes and stays short", () => {
    expect(backFrom(walk("/app/", "/app/find-time/"), "/app/find-time").at).toBe("/app/");
    expect(walk(...Array.from({ length: 30 }, (_, i) => `/app/x${i}`))).toHaveLength(8);
  });
});
