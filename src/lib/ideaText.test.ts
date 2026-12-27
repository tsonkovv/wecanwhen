import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Idea } from "./domain/quickIdeas";

/** Fri 1 Jan 2027, 20:00 on this machine's clock. */
const at = new Date(2027, 0, 1, 20).getTime();
const idea: Idea = { title: "Date night", line: "Date night Fri 8pm", label: "Date night · Fri 8pm", at, stock: true };

describe("a quick idea says its time by the clock of the app (WCW-252)", () => {
  beforeEach(() => {
    vi.resetModules();
    const m = new Map<string, string>();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) });
  });
  const said = async (clock: "12" | "24") => {
    localStorage.setItem("wcw-prefs", JSON.stringify({ clock }));
    return (await import("./ideaText")).localIdea(idea, "en");
  };
  it("24 hours: 20:00, and the line for the parser stays English", async () => {
    const i = await said("24");
    expect(i.label).toBe("Date night · Fri 20:00");
    expect(i.line).toBe("Date night Fri 8pm");
  });
  it("12 hours: 8 PM", async () => {
    expect((await said("12")).label).toMatch(/^Date night · Fri 8\s?pm$/i);
  });
});
