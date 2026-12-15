import { describe, expect, it } from "vitest";
import { inviteMessage, joinGreeting, readInviteHash, withInviteNames } from "./inviteLink";

const base = "https://wecanwhen.app/app/join#t=abc%2B123";

describe("invite link names (WCW-102)", () => {
  it("adds the space and inviter to the fragment, keeping the token", () => {
    const url = withInviteNames(base, { space: "Home", by: "Emma" });
    expect(url.startsWith("https://wecanwhen.app/app/join#")).toBe(true);
    expect(url.split("#")[0]).not.toContain("Home");
    expect(readInviteHash(url.slice(url.indexOf("#")))).toEqual({ token: "abc+123", space: "Home", by: "Emma" });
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
    expect(readInviteHash("#t=abc")).toEqual({ token: "abc", space: "", by: "" });
  });

  it("writes the share message from what it knows", () => {
    expect(inviteMessage({ who: "Jamie", space: "Home", by: "Emma" })).toBe("Jamie, Emma invited you to “Home” on WeCanWhen.");
    expect(inviteMessage({ space: "Home", by: "Emma" })).toBe("Emma invited you to “Home” on WeCanWhen.");
    expect(inviteMessage({ who: "Jamie", space: "Home" })).toBe("Jamie, join “Home” on WeCanWhen.");
    expect(inviteMessage({})).toBe("Join our shared space on WeCanWhen.");
  });

  it("greets on the join page by space and inviter", () => {
    expect(joinGreeting({ space: "Home", by: "Emma" })).toEqual({ title: "Join “Home”", subtitle: "Emma invited you to plan together on WeCanWhen." });
    expect(joinGreeting({ space: "", by: "" })).toEqual({ title: "Join a shared space", subtitle: "Someone invited you to plan together on WeCanWhen." });
  });
});
