import { describe, expect, it } from "vitest";
import { newJoiners, parseSeenMembers } from "./joiners";

const sp = (id: string, members: [string, string, boolean?][], kind = "friends") => ({ id, name: `Space ${id}`, kind, members: members.map(([mid, name, account]) => ({ id: mid, name, account })) });

describe("newJoiners", () => {
  it("records a first look without announcing anyone", () => {
    const r = newJoiners([sp("a", [["u1", "Sam", true], ["u2", "Noor", true]])], null, ["u1"]);
    expect(r.joined).toEqual([]);
    expect(r.next).toEqual({ a: ["u1", "u2"] });
  });
  it("announces a member with an account who wasn't there before", () => {
    const r = newJoiners([sp("a", [["u1", "Sam", true], ["u2", "Noor", true]])], { a: ["u1"] }, ["u1"]);
    expect(r.joined).toEqual([{ spaceId: "a", space: "Space a", names: ["Noor"] }]);
  });
  it("skips names added by hand, me, personal spaces and spaces seen for the first time", () => {
    const r = newJoiners(
      [sp("a", [["u1", "Sam", true], ["m9", "Grandma"]]), sp("p", [["u1", "Sam", true], ["u3", "Eli", true]], "personal"), sp("b", [["u1", "Sam", true], ["u4", "Ana", true]])],
      { a: ["u1"], p: ["u1"] },
      ["u1"],
    );
    expect(r.joined).toEqual([]);
    expect(Object.keys(r.next).sort()).toEqual(["a", "b"]);
  });
  it("announces somebody whose name was typed first, once they take that place over (WCW-242)", () => {
    const typed = newJoiners([sp("a", [["u1", "Sam", true], ["m2", "Noor"]])], null, ["u1"]);
    expect(typed.next).toEqual({ a: ["u1"] });
    const r = newJoiners([sp("a", [["u1", "Sam", true], ["m2", "Noor", true]])], typed.next, ["u1"]);
    expect(r.joined.map((j) => j.names)).toEqual([["Noor"]]);
    expect(newJoiners([sp("a", [["u1", "Sam", true], ["m2", "Noor", true]])], r.next, ["u1"]).joined).toEqual([]);
  });
  it("forgets spaces that are gone", () => {
    expect(newJoiners([], { gone: ["x"] }, []).next).toEqual({});
  });
});

describe("parseSeenMembers", () => {
  it("reads a stored map and rejects junk", () => {
    expect(parseSeenMembers('{"a":["u1",2]}')).toEqual({ a: ["u1"] });
    expect(parseSeenMembers("[]")).toBeNull();
    expect(parseSeenMembers("nope")).toBeNull();
    expect(parseSeenMembers(null)).toBeNull();
  });
});
