import { describe, expect, it } from "vitest";
import { answer, goingIds, isAnswer, summary, tally } from "./whosIn";

describe("who's in", () => {
  it("sets, changes and clears one person's answer", () => {
    let r = answer(undefined, "me", "going");
    expect(r).toEqual({ me: "going" });
    r = answer(r, "sam", "maybe");
    r = answer(r, "me", "no");
    expect(r).toEqual({ me: "no", sam: "maybe" });
    r = answer(r, "sam", "maybe"); // same answer again clears it
    expect(r).toEqual({ me: "no" });
    expect(answer(r, "me", null)).toBeUndefined();
  });
  it("counts only people still in the space", () => {
    const r = { me: "going", sam: "maybe", gone: "going" } as const;
    expect(tally(r, ["me", "sam", "mira"])).toEqual({ going: 1, maybe: 1, no: 0, waiting: 1 });
    expect(summary(r, ["me", "sam", "mira"])).toBe("1 going · 1 maybe");
    expect(summary(undefined, ["me"])).toBe("");
  });
  it("splits a cost between the people going, in space order", () => {
    expect(goingIds({ sam: "going", me: "going", mira: "no" }, ["me", "mira", "sam"])).toEqual(["me", "sam"]);
    expect(goingIds(undefined, ["me"])).toEqual([]);
  });
  it("accepts only the three answers", () => {
    expect(isAnswer("going")).toBe(true);
    expect(isAnswer("yes")).toBe(false);
  });
});
