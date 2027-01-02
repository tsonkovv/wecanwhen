import { describe, expect, it } from "vitest";
import { INVITE_MS, readInvitesSent } from "./invitesSent";

const NOW = Date.UTC(2026, 11, 29, 12);

describe("invites that went out from this phone (WCW-257)", () => {
  it("keeps an invite for as long as its link works", () => {
    const raw = JSON.stringify({ jamie: NOW - 1000, noor: NOW - INVITE_MS + 1, old: NOW - INVITE_MS });
    expect(Object.keys(readInvitesSent(raw, NOW))).toEqual(["jamie", "noor"]);
  });
  it("leaves out what is not a time, and one from a clock that ran ahead", () => {
    expect(readInvitesSent(JSON.stringify({ a: "yes", b: null, c: NOW + 5000 }), NOW)).toEqual({});
    for (const raw of [null, "", "no json", "[1,2]", "7"]) expect(readInvitesSent(raw, NOW)).toEqual({});
  });
});
