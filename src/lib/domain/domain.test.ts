import { describe, expect, it } from "vitest";
import { findCandidateWindows } from "./availability";
import { balances, splitByWeights, splitEqually, suggestSettlements, validateCustomSplit } from "./money";
import { canCreateSharedSpace, canInvite, can, isProActive, PAST_DUE_GRACE_MS } from "./entitlements";

const H = 3_600_000;
const t = (iso: string) => Date.parse(iso);

describe("findCandidateWindows", () => {
  const day = { rangeStart: t("2026-12-16T00:00:00Z"), rangeEnd: t("2026-12-17T00:00:00Z") };

  it("returns only overlap where everyone has published free", () => {
    const res = findCandidateWindows(
      [
        { participantId: "alex", intervals: [{ start: t("2026-12-16T08:00Z"), end: t("2026-12-16T16:00Z"), status: "free" }] },
        { participantId: "jamie", intervals: [{ start: t("2026-12-16T10:00Z"), end: t("2026-12-16T20:00Z"), status: "free" }] },
      ],
      { ...day, minDurationMs: H, includePossible: false },
    );
    expect(res).toEqual([
      { start: t("2026-12-16T10:00Z"), end: t("2026-12-16T16:00Z"), kind: "confirmed", unknownParticipants: [] },
    ]);
  });

  it("treats unknown as not free", () => {
    const res = findCandidateWindows(
      [
        { participantId: "alex", intervals: [{ start: day.rangeStart, end: day.rangeEnd, status: "free" }] },
        { participantId: "jamie", intervals: [] },
      ],
      { ...day, minDurationMs: H },
    );
    expect(res.filter((w) => w.kind === "confirmed")).toHaveLength(0);
    expect(res[0]).toMatchObject({ kind: "possible", unknownParticipants: ["jamie"] });
  });

  it("time nobody has shared is not a candidate", () => {
    const res = findCandidateWindows(
      [
        { participantId: "a", intervals: [{ start: t("2026-12-16T10:00Z"), end: t("2026-12-16T12:00Z"), status: "free" }] },
        { participantId: "b", intervals: [] },
      ],
      { ...day, minDurationMs: H },
    );
    expect(res).toEqual([
      { start: t("2026-12-16T10:00Z"), end: t("2026-12-16T12:00Z"), kind: "possible", unknownParticipants: ["b"] },
    ]);
  });

  it("busy beats free and splits windows; short windows dropped", () => {
    const res = findCandidateWindows(
      [
        {
          participantId: "a",
          intervals: [
            { start: t("2026-12-16T08:00Z"), end: t("2026-12-16T18:00Z"), status: "free" },
            { start: t("2026-12-16T12:00Z"), end: t("2026-12-16T13:30Z"), status: "busy" },
          ],
        },
        { participantId: "b", intervals: [{ start: t("2026-12-16T08:00Z"), end: t("2026-12-16T18:00Z"), status: "free" }] },
      ],
      { ...day, minDurationMs: 4 * H, includePossible: false },
    );
    // 08–12 (4h) kept, 13:30–18 (4.5h) kept, longest first
    expect(res.map((w) => [w.start, w.end])).toEqual([
      [t("2026-12-16T13:30Z"), t("2026-12-16T18:00Z")],
      [t("2026-12-16T08:00Z"), t("2026-12-16T12:00Z")],
    ]);
  });

  it("handles overnight shifts across the range boundary", () => {
    const res = findCandidateWindows(
      [
        {
          participantId: "nurse",
          intervals: [
            { start: t("2026-12-15T22:00Z"), end: t("2026-12-16T06:00Z"), status: "busy" },
            { start: t("2026-12-16T06:00Z"), end: t("2026-12-17T00:00Z"), status: "free" },
          ],
        },
      ],
      { ...day, minDurationMs: H, includePossible: false },
    );
    expect(res[0]).toMatchObject({ start: t("2026-12-16T06:00Z"), end: day.rangeEnd });
  });

  it("rejects malformed intervals", () => {
    expect(() =>
      findCandidateWindows([{ participantId: "x", intervals: [{ start: 5, end: 5, status: "free" }] }], {
        rangeStart: 0,
        rangeEnd: 10,
        minDurationMs: 1,
      }),
    ).toThrow(RangeError);
  });
});

describe("money", () => {
  it("equal split sums exactly", () => {
    const s = splitEqually(1000, ["a", "b", "c"]);
    expect(s.map((x) => x.amountMinor)).toEqual([334, 333, 333]);
    expect(s.reduce((n, x) => n + x.amountMinor, 0)).toBe(1000);
  });

  it("weighted split sums exactly for many random cases", () => {
    for (let k = 0; k < 500; k++) {
      const total = Math.floor(Math.random() * 1_000_000);
      const n = 1 + Math.floor(Math.random() * 12);
      const w = Array.from({ length: n }, (_, i) => ({ memberId: `m${i}`, weight: 1 + Math.floor(Math.random() * 5) }));
      const s = splitByWeights(total, w);
      expect(s.reduce((a, x) => a + x.amountMinor, 0)).toBe(total);
      expect(s.every((x) => Number.isInteger(x.amountMinor) && x.amountMinor >= 0)).toBe(true);
    }
  });

  it("zero-weight members pay nothing", () => {
    expect(splitByWeights(101, [{ memberId: "a", weight: 1 }, { memberId: "b", weight: 0 }])).toEqual([
      { memberId: "a", amountMinor: 101 },
      { memberId: "b", amountMinor: 0 },
    ]);
  });

  it("rejects fractional amounts and mismatched custom splits", () => {
    expect(() => splitEqually(10.5, ["a"])).toThrow(RangeError);
    expect(() => validateCustomSplit(100, [{ memberId: "a", amountMinor: 60 }, { memberId: "b", amountMinor: 39 }])).toThrow(
      /sum to 99/,
    );
  });

  it("balances net to zero and settlements clear them", () => {
    const exp = [
      { id: "1", paidBy: "a", currency: "EUR" as const, totalMinor: 9000, shares: splitEqually(9000, ["a", "b", "c"]) },
      { id: "2", paidBy: "b", currency: "EUR" as const, totalMinor: 3000, shares: splitEqually(3000, ["b", "c"]) },
      { id: "3", paidBy: "c", currency: "CZK" as const, totalMinor: 50000, shares: splitEqually(50000, ["a", "c"]) },
    ];
    const bal = balances("EUR", exp);
    expect([...bal.values()].reduce((a, b) => a + b, 0)).toBe(0);
    expect(Object.fromEntries(bal)).toEqual({ a: 6000, b: -1500, c: -4500 });
    const sugg = suggestSettlements("EUR", bal);
    const after = balances("EUR", exp, sugg);
    expect([...after.values()].every((v) => v === 0)).toBe(true);
    expect(sugg.length).toBeLessThanOrEqual(2);
  });
});

describe("entitlements", () => {
  const now = t("2026-12-16T12:00Z");

  it("free ownership cap blocks the third shared space only", () => {
    expect(canCreateSharedSpace(1).allowed).toBe(true);
    expect(canCreateSharedSpace(2)).toEqual({ allowed: false, reason: "owned_space_cap" });
  });

  it("pending invites reserve seats", () => {
    expect(canInvite({ kind: "friends", activeMembers: 6, pendingInvites: 1, pro: false }).allowed).toBe(true);
    expect(canInvite({ kind: "friends", activeMembers: 6, pendingInvites: 2, pro: false }).allowed).toBe(false);
    expect(canInvite({ kind: "friends", activeMembers: 24, pendingInvites: 0, pro: true }).allowed).toBe(true);
    expect(canInvite({ kind: "personal", activeMembers: 1, pendingInvites: 0, pro: true }).allowed).toBe(false);
  });

  it("subscription state machine", () => {
    const end = t("2026-12-20T00:00Z");
    expect(isProActive({ status: "trialing" }, now)).toBe(true);
    expect(isProActive({ status: "active", revoked: true }, now)).toBe(false);
    expect(isProActive({ status: "canceled", currentPeriodEnd: end }, now)).toBe(true);
    expect(isProActive({ status: "canceled", currentPeriodEnd: end }, end + 1)).toBe(false);
    expect(isProActive({ status: "past_due", currentPeriodEnd: end }, end + PAST_DUE_GRACE_MS - 1)).toBe(true);
    expect(isProActive({ status: "past_due", currentPeriodEnd: end }, end + PAST_DUE_GRACE_MS)).toBe(false);
    expect(isProActive({ status: "unpaid" }, now)).toBe(false);
    expect(isProActive({ status: "none", legacyGrant: true }, now)).toBe(true);
  });

  it("expiry never blocks read/export/delete or core collaboration", () => {
    for (const c of ["read", "export", "delete", "core_write"] as const) expect(can(c, false).allowed).toBe(true);
    expect(can("premium_write", false)).toEqual({ allowed: false, reason: "pro_required" });
  });
});

import { parseQty } from "../store";
describe("shopping quantity parsing", () => {
  it("only treats numbers and known units as quantity", () => {
    expect(parseQty("2 oat milk")).toEqual({ qty: "2", title: "oat milk" });
    expect(parseQty("500 g flour")).toEqual({ qty: "500 g", title: "flour" });
    expect(parseQty("1,5l juice")).toEqual({ qty: "1,5l", title: "juice" });
    expect(parseQty("3x yoghurt")).toEqual({ qty: "3x", title: "yoghurt" });
    expect(parseQty("bread")).toEqual({ title: "bread" });
    expect(parseQty("7up")).toEqual({ title: "7up" });
  });
});

import { authErrorMessage } from "../supabase";
describe("sign-in error messages", () => {
  it("maps each Supabase error to the right step-specific message", () => {
    expect(authErrorMessage({ code: "email_address_invalid", status: 400 })).toBe("Please check the email address.");
    expect(authErrorMessage({ code: "email_address_not_authorized", status: 400 })).toMatch(/can't be sent/);
    expect(authErrorMessage({ code: "over_email_send_rate_limit", status: 429 })).toMatch(/Too many/);
    expect(authErrorMessage({ code: "otp_expired", status: 403 }, "code")).toMatch(/code didn't work/);
    expect(authErrorMessage({ code: "otp_expired", status: 403 }, "email")).not.toMatch(/code didn't work/);
    expect(authErrorMessage({ code: "weird", status: 500 })).toMatch(/went wrong/);
  });
});
