import { describe, expect, it } from "vitest";
import { hasCompany, hasMarkedTime, spaceToFill, withHidden, withoutHidden } from "./inviteFirst";

const sp = (id: string, kind: string, members: number, owner = "me", createdAt = 1) => ({ id, name: id, kind, owner, members: Array.from({ length: members }, (_, i) => ({ id: i ? `m${i}` : "me" })), createdAt });

describe("spaceToFill", () => {
  it("asks for people in a shared space you made alone", () => {
    expect(spaceToFill([sp("p", "personal", 1), sp("f", "friends", 1)], "me", null)?.id).toBe("f");
  });
  it("never for the personal space, a space with company, or one someone else owns", () => {
    expect(spaceToFill([sp("p", "personal", 1), sp("c", "couple", 2), sp("o", "friends", 1, "them")], "me", null)).toBeNull();
  });
  it("picks the oldest lone space, or the one the filter is on", () => {
    const list = [sp("b", "friends", 1, "me", 2), sp("a", "household", 1, "me", 1), sp("c", "couple", 2)];
    expect(spaceToFill(list, "me", null)?.id).toBe("a");
    expect(spaceToFill(list, "me", "b")?.id).toBe("b");
    expect(spaceToFill(list, "me", "c")).toBeNull();
  });
  it("where people can join, a name you typed isn't company yet: only who joined counts (WCW-242)", () => {
    const named = { ...sp("c", "couple", 0), members: [{ id: "me" }, { id: "petr" }] };
    const joined = { ...named, members: [{ id: "me", account: true }, { id: "petr", account: true }] };
    const withKid = { ...named, members: [{ id: "me" }, { id: "petr", account: true }, { id: "kid" }] };
    expect(spaceToFill([named], "me", null, [], true)?.id).toBe("c");
    expect(spaceToFill([named], "me", "c", [], true)?.id).toBe("c");
    expect(spaceToFill([joined], "me", null, [], true)).toBeNull();
    expect(spaceToFill([withKid], "me", null, [], true)).toBeNull();
    expect(spaceToFill([named], "me", null, ["c"], true), "closed with the X").toBeNull();
    expect(spaceToFill([named], "me", null), "a build without accounts: names are all it has").toBeNull();
  });
  it("both kept the same week and one joined the other: nobody is asked into the copy that is left over (WCW-242)", () => {
    const mine = { ...sp("mine", "couple", 0), members: [{ id: "me", name: "Bo", account: true }, { id: "x", name: "Ana " }] };
    const hers = { ...sp("hers", "couple", 0, "ana"), members: [{ id: "ana", name: "ana", account: true }, { id: "me", name: "Bo", account: true }] };
    expect(spaceToFill([mine, hers], "me", null, [], true)).toBeNull();
    expect(spaceToFill([mine, hers], "me", "mine", [], true)).toBeNull();
    expect(spaceToFill([mine], "me", null, [], true)?.id, "not together yet").toBe("mine");
    const flat = { ...mine, id: "flat", members: [...mine.members, { id: "y", name: "Noor" }] };
    expect(spaceToFill([flat, hers], "me", null, [], true)?.id, "Noor is still missing").toBe("flat");
    const alone = { ...mine, id: "alone", members: [{ id: "me", name: "Bo", account: true }] };
    expect(spaceToFill([alone, hers], "me", null, [], true)?.id, "a new space with only you in it").toBe("alone");
  });
  it("company means at least two people", () => {
    expect(hasCompany([1])).toBe(false);
    expect(hasCompany([1, 2])).toBe(true);
  });
  it("skips spaces whose card was closed, and comes back after Undo", () => {
    const list = [sp("a", "household", 1, "me", 1), sp("b", "friends", 1, "me", 2)];
    const h = withHidden([], "a");
    expect(spaceToFill(list, "me", null, h)?.id).toBe("b");
    expect(spaceToFill(list, "me", "a", h)).toBeNull();
    expect(withHidden(h, "a")).toEqual(["a"]);
    expect(spaceToFill(list, "me", null, withoutHidden(h, "a"))?.id).toBe("a");
  });
});

describe("hasMarkedTime", () => {
  it("is false until you mark something yourself", () => {
    expect(hasMarkedTime([], "me")).toBe(false);
    expect(hasMarkedTime([{ memberId: "sam" }], "me")).toBe(false);
    expect(hasMarkedTime([{ memberId: "sam" }, { memberId: "me" }], "me")).toBe(true);
  });
});
