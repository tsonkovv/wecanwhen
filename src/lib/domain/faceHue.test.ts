import { describe, expect, it } from "vitest";
import { faceHue } from "./faceHue";

const spaces = [
  { members: [{ id: "me" }] },
  { members: [{ id: "me" }, { id: "sam" }] },
  { members: [{ id: "ana" }, { id: "me" }, { id: "sam" }, { id: "leo" }] },
];

describe("a person's colour", () => {
  it("gives you the accent, wherever you stand in the list", () => {
    expect(faceHue(spaces, "me", "me")).toBe("you");
  });
  it("tells people in one space apart", () => {
    const all = ["me", "sam", "ana", "leo"].map((id) => faceHue(spaces, "me", id));
    expect(new Set(all).size).toBe(4);
  });
  it("doesn't change when someone new joins after them", () => {
    const more = [...spaces, { members: [{ id: "me" }, { id: "kim" }] }];
    expect(faceHue(more, "me", "sam")).toBe(faceHue(spaces, "me", "sam"));
  });
  it("still has a colour for someone who has left", () => {
    expect(faceHue(spaces, "me", "gone")).not.toBe("you");
    expect(faceHue([], "me", "gone")).toBe("orange");
  });
});
