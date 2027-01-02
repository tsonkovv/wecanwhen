import { describe, expect, it } from "vitest";
import { MAX_POLL_OPTIONS, suggestOption, timeLength } from "./pollSuggest";

let n = 0;
const id = () => `n${++n}`;
const poll = (over = {}) => ({
  question: "Where should we eat?",
  options: [
    { id: "a", label: "Pizza", votes: ["me"] },
    { id: "b", label: "Sushi", votes: [] as string[] },
  ],
  ...over,
});

describe("suggest an answer (WCW-145)", () => {
  it("adds the answer and votes for it", () => {
    const r = suggestOption(poll(), "  Thai   food ", "m2", id);
    expect(r.ok && r.added).toBe(true);
    if (!r.ok) return;
    expect(r.poll.options.at(-1)).toMatchObject({ label: "Thai food", votes: ["m2"] });
    expect(r.poll.options).toHaveLength(3);
  });

  it("votes for an answer that is already there instead of adding it twice", () => {
    const r = suggestOption(poll(), "sushi", "m2", id);
    expect(r.ok && !r.added && r.optionId).toBe("b");
    if (r.ok) expect(r.poll.options.find((o) => o.id === "b")?.votes).toEqual(["m2"]);
    const again = suggestOption(poll(), "PIZZA", "me", id);
    if (again.ok) expect(again.poll.options[0].votes).toEqual(["me"]);
  });

  it("refuses on a decided poll, an empty answer and a full poll", () => {
    expect(suggestOption(poll({ confirmedOptionId: "a" }), "Thai", "me", id)).toEqual({ ok: false, reason: "decided" });
    expect(suggestOption(poll(), "   ", "me", id)).toEqual({ ok: false, reason: "empty" });
    const full = poll({ options: Array.from({ length: MAX_POLL_OPTIONS }, (_, i) => ({ id: `o${i}`, label: `O${i}`, votes: [] })) });
    expect(suggestOption(full, "One more", "me", id)).toEqual({ ok: false, reason: "full" });
    // still lets you vote for one that is there
    expect(suggestOption(full, "o3", "me", id).ok).toBe(true);
  });

  it("keeps the database's label limit", () => {
    const r = suggestOption(poll(), "x".repeat(200), "me", id);
    if (r.ok) expect(r.poll.options.at(-1)?.label).toHaveLength(80);
  });

  it("puts another time in time order and matches a time already offered", () => {
    const H = 3_600_000;
    const p = poll({ options: [{ id: "t1", label: "Fri 18–20", start: 10 * H, end: 12 * H, votes: [] }, { id: "t2", label: "Sat 18–20", start: 34 * H, end: 36 * H, votes: [] }] });
    expect(timeLength(p)).toBe(2 * H);
    const r = suggestOption(p, "Sat 10–12", "m2", id, { start: 26 * H, end: 28 * H });
    if (r.ok) expect(r.poll.options.map((o) => o.label)).toEqual(["Fri 18–20", "Sat 10–12", "Sat 18–20"]);
    const twin = suggestOption(p, "Friday evening", "m2", id, { start: 10 * H, end: 12 * H });
    expect(twin.ok && twin.optionId).toBe("t1");
    expect(timeLength(poll())).toBeUndefined();
  });
});
