import { describe, expect, it } from "vitest";
import { emptyState, type Space, type State } from "../store";
import { exportFileName, privacyMessage, spacesToHandOver } from "./privacy";

const space = (over: Partial<Space>): Space => ({ id: "s1", name: "Home", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }], ...over });
const state = (spaces: Space[]): State => ({ ...emptyState(), spaces });

describe("spaces to hand over before deleting an account (WCW-D33)", () => {
  it("lists my shared spaces where someone else has an account", () => {
    const s = state([space({ members: [{ id: "me", name: "Alex" }, { id: "m2", name: "Jamie", account: true }, { id: "m3", name: "Kid" }] })]);
    expect(spacesToHandOver(s)).toEqual([{ spaceId: "s1", spaceName: "Home", candidates: [{ id: "m2", name: "Jamie" }] }]);
  });
  it("ignores my personal space, spaces others own, and people without an account", () => {
    const s = state([
      space({ id: "p", kind: "personal" }),
      space({ id: "o", owner: "m9", members: [{ id: "me", name: "Alex" }, { id: "m9", name: "Sam", account: true }] }),
      space({ id: "n", members: [{ id: "me", name: "Alex" }, { id: "m3", name: "Kid" }] }),
    ]);
    expect(spacesToHandOver(s)).toEqual([]);
  });
});

describe("privacy error messages", () => {
  it("passes our own server messages through", () => {
    const m = "You own shared spaces that others use: Home. Hand them over or delete them first.";
    expect(privacyMessage({ code: "P0001", message: m })).toBe(m);
  });
  it("explains an expired sign-in and being offline", () => {
    expect(privacyMessage({ code: "28000", message: "Sign in first" })).toMatch(/sign in again/i);
    expect(privacyMessage({ message: "TypeError: Failed to fetch" })).toMatch(/offline/);
  });
  it("hides other database errors", () => {
    expect(privacyMessage({ code: "42501", message: "permission denied for table spaces" })).toMatch(/Something went wrong/);
  });
  it("names the export file by date", () => {
    expect(exportFileName(new Date("2026-12-14T10:00:00Z"))).toBe("wecanwhen-account-2026-12-14.json");
  });
});
