import { describe, expect, it } from "vitest";
import { cleanGuestName, guestVoteId, guestVoteName, isGuestVote, parseGuestPoll, rpcRequest, TOKEN, voteLink } from "./guestPoll";

describe("guest poll (WCW-153)", () => {
  it("reads the database answer and drops junk", () => {
    const p = parseGuestPoll({
      question: "Where?", space: "Trip", closes_on: "2026-12-20", open: true, hidden: false, decided: null,
      options: [
        { id: "a", label: "Lake", votes: 2, names: ["Mia", 3, "Sam"], start: "2026-12-20T18:00:00Z", end: "2026-12-20T20:00:00Z" },
        { id: "", label: "broken" },
        "nope",
      ],
    });
    expect(p).toEqual({
      question: "Where?", space: "Trip", closesOn: "2026-12-20", open: true, hidden: false,
      options: [{ id: "a", label: "Lake", votes: 2, names: ["Mia", "Sam"], start: Date.parse("2026-12-20T18:00:00Z"), end: Date.parse("2026-12-20T20:00:00Z") }],
    });
    expect(parseGuestPoll(null)).toBeNull();
    expect(parseGuestPoll({ question: "x" })).toBeNull();
  });

  it("keeps guest votes apart from member ids", () => {
    const id = guestVoteId("k-1", "Mia: the tall one");
    expect(isGuestVote(id)).toBe(true);
    expect(isGuestVote("2f1c…")).toBe(false);
    expect(guestVoteName(id)).toBe("Mia: the tall one");
  });

  it("builds the link and requests without credentials", () => {
    expect(voteLink("https://wecanwhen.app", "abcDEF0123456789_-")).toBe("https://wecanwhen.app/vote#abcDEF0123456789_-");
    expect(voteLink("https://wecanwhen.app", "abc", "/cs")).toBe("https://wecanwhen.app/cs/vote#abc");
    expect(TOKEN.test("abcDEF0123456789_-")).toBe(true);
    expect(TOKEN.test("short")).toBe(false);
    const r = rpcRequest({ url: "https://x.supabase.co", key: "sb_publishable_1" }, "guest_poll", { p_token: "t" });
    expect(r.url).toBe("https://x.supabase.co/rest/v1/rpc/guest_poll");
    expect(r.init.credentials).toBe("omit");
    expect((r.init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("cleans names like the database", () => {
    expect(cleanGuestName("  Mia   K  ")).toBe("Mia K");
    expect(cleanGuestName("x".repeat(50))).toHaveLength(40);
  });
});
