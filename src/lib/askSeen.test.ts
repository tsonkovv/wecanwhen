import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAskSeen, noteSeen, noteTaken, readSeen } from "./askSeen";
import type { AskView } from "./domain/asks";

const view = (id: string, said: AskView["said"]): AskView => ({ ask: { id, spaceId: "home", kind: "task", items: ["t1"], by: "me", at: 0 }, titles: ["Bins"], asked: ["tom"], said, waiting: [], over: false });
const kept = new Map<string, string>();
beforeEach(() => { kept.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) }); });

describe("since when this phone has shown an answer", () => {
  it("is new until it was shown, and new again when it is another answer", () => {
    expect(readSeen().at(view("a1", { tom: "yes" }))).toBeUndefined();
    noteSeen([view("a1", { tom: "yes" })], ["a1"], 100);
    noteSeen([view("a1", { tom: "yes" })], ["a1"], 200);
    expect(readSeen().at(view("a1", { tom: "yes" }))).toBe(100);
    expect(readSeen().at(view("a1", { tom: "no" }))).toBeUndefined();
  });
  it("forgets questions that are gone, and what isn't answered yet", () => {
    noteSeen([view("a1", { tom: "yes" }), view("a2", {})], ["a1", "a2"], 100);
    expect(readSeen().at(view("a2", {}))).toBeUndefined();
    noteSeen([], ["a2"], 200);
    expect(readSeen().at(view("a1", { tom: "yes" }))).toBeUndefined();
  });
  it("an offer that was taken is written down once", () => {
    expect(readSeen().taken("a1")).toBe(false);
    noteTaken("a1");
    noteSeen([view("a1", { tom: "yes" })], ["a1"], 100);
    expect(readSeen().taken("a1")).toBe(true);
    forgetAskSeen();
    expect(readSeen().taken("a1")).toBe(false);
  });
  it("broken or full storage only means it is new", () => {
    kept.set("wcw-asks-seen-v1", "[1");
    expect(readSeen().at(view("a1", { tom: "yes" }))).toBeUndefined();
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("full"); } });
    expect(() => noteSeen([view("a1", { tom: "yes" })], ["a1"], 1)).not.toThrow();
  });
});
