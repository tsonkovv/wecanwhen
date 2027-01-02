import { describe, expect, it } from "vitest";
import { ampm, quickIdeas } from "./quickIdeas";
import { parseQuickPlan, parseQuickTask } from "./quickEntry";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const KINDS = ["couple", "household", "family", "friends", "travel", "personal", "custom"] as const;
// Every day of a week, morning and late evening.
const NOWS = Array.from({ length: 14 }, (_, i) => new Date(2026, 11, 14 + Math.floor(i / 2), i % 2 ? 22 : 9, 15));

describe("quickIdeas", () => {
  it("formats times like people type them", () => {
    expect(ampm(19, 0)).toBe("7pm");
    expect(ampm(19, 30)).toBe("7:30pm");
    expect(ampm(0, 0)).toBe("12am");
    expect(ampm(12, 0)).toBe("12pm");
  });

  it("every plan idea reads as a day and time still to come", () => {
    for (const k of KINDS) for (const now of NOWS) {
      const ideas = quickIdeas("plan", { spaceKind: k, now });
      expect(ideas.length).toBeGreaterThan(0);
      for (const i of ideas) {
        const q = parseQuickPlan(i.line, iso(now), hhmm(now));
        expect(q.date, i.line).toBeDefined();
        expect(q.from, i.line).toBeDefined();
        const at = new Date(`${q.date}T${q.from}:00`);
        expect(at.getTime(), `${i.line} at ${now}`).toBeGreaterThan(now.getTime());
        expect(q.title.length).toBeGreaterThan(1);
      }
    }
  });

  it("every chore idea repeats", () => {
    for (const k of KINDS) {
      for (const i of quickIdeas("chore", { spaceKind: k, now: NOWS[0] })) {
        const q = parseQuickTask(i.line, iso(NOWS[0]), "09:15", []);
        expect(q.repeat, i.line).toBeDefined();
        expect(i.label.toLowerCase()).toContain(q.title.toLowerCase().split(" ")[0]);
      }
    }
  });

  it("puts what this space did before first, and leaves out what's already there", () => {
    const now = NOWS[2];
    const t = now.getTime();
    const past = [{ title: "Water the garden", at: t - 3 * 86_400_000 }, { title: "Water the garden", at: t - 10 * 86_400_000 }, { title: "Once a year thing", at: t - 60 * 86_400_000 }];
    const ideas = quickIdeas("task", { spaceKind: "household", now, past, open: ["Pay the bills"] });
    expect(ideas[0].label).toBe("Water the garden");
    expect(ideas.map((i) => i.label)).not.toContain("Pay the bills");
    expect(ideas.map((i) => i.label)).not.toContain("Once a year thing");
    expect(ideas.length).toBeLessThanOrEqual(6);
  });

  it("offers past plans on their usual day and time", () => {
    const now = new Date(2026, 11, 15, 9, 0); // Tue
    const fri = new Date(2026, 11, 11, 19, 30).getTime();
    const ideas = quickIdeas("plan", { spaceKind: "couple", now, past: [{ title: "Pizza", at: fri, start: fri }, { title: "Pizza", at: fri - 7 * 86_400_000, start: fri - 7 * 86_400_000 }] });
    expect(ideas[0]).toMatchObject({ label: "Pizza · Fri 7:30pm", line: "Pizza Fri 7:30pm", title: "Pizza", stock: false });
  });

  it("shopping: often bought first, then staples, nothing twice or already listed", () => {
    const ideas = quickIdeas("shopping", { spaceKind: "household", now: NOWS[0], bought: ["Oat milk", "Bread"], open: ["milk"] });
    expect(ideas.map((i) => i.line)).toEqual(["Oat milk", "Bread", "Eggs", "Coffee", "Bananas", "Toilet paper"]);
  });
});
