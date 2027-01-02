import { describe, expect, it } from "vitest";
import { alreadyIn, readInviteHash, withInviteNames } from "./inviteLink";

const base = "https://wecanwhen.app/app/join#t=abc%2B123";

describe("invite link names (WCW-102)", () => {
  it("adds the space, the inviter and who it is for to the fragment, keeping the token", () => {
    const url = withInviteNames(base, { space: "Home", by: "Emma", to: "Jamie" });
    expect(url.startsWith("https://wecanwhen.app/app/join#")).toBe(true);
    expect(url.split("#")[0]).not.toMatch(/Home|Emma|Jamie/);
    expect(readInviteHash(url.slice(url.indexOf("#")))).toEqual({ token: "abc+123", space: "Home", by: "Emma", to: "Jamie" });
  });

  it("round-trips names with spaces, ampersands and accents", () => {
    const url = withInviteNames(base, { space: "Kids & grandparents", by: "Zoë" });
    expect(readInviteHash(url.slice(url.indexOf("#")))).toMatchObject({ space: "Kids & grandparents", by: "Zoë" });
  });

  it("leaves out empty names and caps long ones", () => {
    const url = withInviteNames(base, { space: "  ", by: "x".repeat(80) });
    const h = readInviteHash(url.slice(url.indexOf("#")));
    expect(h.space).toBe("");
    expect(h.by).toHaveLength(40);
  });

  it("does nothing to a link without a fragment", () => {
    expect(withInviteNames("https://wecanwhen.app/app/join", { space: "Home" })).toBe("https://wecanwhen.app/app/join");
  });

  it("an old link without names still reads its token", () => {
    expect(readInviteHash("#t=abc")).toEqual({ token: "abc", space: "", by: "", to: "" });
  });
});

describe("a link for somebody else in a space this phone is in (WCW-257)", () => {
  const home = { id: "h", owner: "me", name: "Home", members: [{ id: "me", name: "me", account: true }, { id: "j", name: "Jamie" }] };
  const label = (sp: { name: string }) => sp.name;
  const link = { space: "Home", by: "Emma", to: "Jamie" };
  it("is known by its names, while nobody has joined with it", () => {
    expect(alreadyIn([home], label, "Emma", link)?.id).toBe("h");
    expect(alreadyIn([{ ...home, members: [home.members[0], { id: "j", name: "Jamie", account: true }] }], label, "Emma", link)).toBeUndefined();
    expect(alreadyIn([home], label, "Emma", { ...link, to: "Noor" })).toBeUndefined();
    expect(alreadyIn([home], label, "Emma", { ...link, to: "" })).toBeUndefined(); // a link from before says no name
  });
  it("also for somebody else in it, and never for a space of the same name", () => {
    const theirs = { id: "t", owner: "e", name: "Home", members: [{ id: "me", name: "me", account: true }, { id: "e", name: "Emma", account: true }, { id: "j", name: "Jamie" }] };
    expect(alreadyIn([theirs], label, "Sam", link)?.id).toBe("t");
    expect(alreadyIn([home], label, "Sam", link)).toBeUndefined(); // Sam's own Home, with a Jamie in it
  });
});
