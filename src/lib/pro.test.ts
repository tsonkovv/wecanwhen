import { describe, expect, it } from "vitest";
import { canUse, PRO_ONLY, userHasPro } from "./pro";

const space = (id: string, me = true) => ({ id, name: id, kind: "friends" as const, members: me ? [{ id: "me", name: "You" }] : [{ id: "x", name: "X" }], createdAt: 0, owner: "me" });
const s = { spaces: [space("a"), space("b"), space("other", false)] };

describe("Pro check (WCW-D67)", () => {
  it("a person has Pro when any space they're in has it", () => {
    expect(userHasPro(s, (id) => id === "b")).toBe(true);
    expect(userHasPro(s, (id) => id === "other")).toBe(false);
    expect(userHasPro(s, () => false)).toBe(false);
  });

  it("Pro-only features stay locked without Pro, open with it or in preview", () => {
    expect(PRO_ONLY["timeline-match"]).toBe(true);
    expect(canUse("timeline-match", undefined, s, () => false, false)).toBe(false);
    expect(canUse("timeline-match", "a", s, (id) => id === "a", false)).toBe(true);
    expect(canUse("timeline-match", "a", s, (id) => id === "b", false)).toBe(true);
    expect(canUse("timeline-match", undefined, s, () => false, true)).toBe(true);
  });
});
