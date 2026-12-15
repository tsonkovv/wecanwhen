/**
 * Plan policy from PRODUCT-CONTRACT.md (business hypothesis, pending founder
 * approval — change only through a DECISIONS.md record).
 *
 * Server-authoritative: the client may call these for UI hints, but every
 * gated write must be re-checked on the server against reconciled billing state.
 */

/**
 * WCW-D71 (founder, 2026-12-15): Free = 6 people across 2 owned shared spaces,
 * one of up to 4 (a family) and one of up to 2 (a couple or a friend).
 * WCW-D72 (founder, 2026-12-15): a Pro space holds up to 8 and doesn't count toward the 2.
 * Mirrors private.member_cap() in supabase/migrations/*_free_group_limits.sql.
 */
export const PLAN_LIMITS = {
  free: { ownedSharedSpaces: 2, membersPerSharedSpace: 4, smallSpaceMembers: 2 },
  pro: { membersPerSharedSpace: 8 },
} as const;

/** Stripe subscription statuses we reconcile from webhooks + provider reads. */
export type SubscriptionStatus =
  | "none"
  | "incomplete"
  | "incomplete_expired"
  | "trialing"
  | "active"
  | "past_due"
  | "unpaid"
  | "canceled"
  | "paused";

export interface SpaceEntitlementInput {
  /** Reconciled status for this space's sponsor subscription (Stripe is the source). */
  status: SubscriptionStatus;
  /** When the failed renewal was first seen (epoch ms); grace runs from here. */
  pastDueSince?: number;
  /** Founder legacy grant, original private household only (D005). */
  legacyGrant?: boolean;
  /** Fully refunded: overrides everything except legacy. */
  revoked?: boolean;
}

/** Grace after a failed renewal (WCW-D13 proposal) while Stripe retries the card. */
export const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Mirrors private.subscription_entitles() in supabase/migrations/*_billing.sql,
 * which is what the server enforces. Cancel-at-period-end stays "active" at
 * Stripe until the period ends, so "canceled" always means ended.
 */
export function isProActive(e: SpaceEntitlementInput, now: number): boolean {
  if (e.legacyGrant) return true;
  if (e.revoked) return false;
  switch (e.status) {
    case "trialing":
    case "active":
      return true;
    case "past_due":
      return now < (e.pastDueSince ?? now) + PAST_DUE_GRACE_MS;
    default:
      return false;
  }
}

export type SpaceKind = "personal" | "couple" | "household" | "family" | "friends" | "travel" | "custom";

export interface GateResult {
  allowed: boolean;
  reason?: "owned_space_cap" | "member_cap" | "pro_required" | "personal_space_not_shareable";
}

/** Free ownership cap blocks creating, never joining. Personal and Pro spaces don't count. */
export function canCreateSharedSpace(ownedSharedSpaceCount: number): GateResult {
  return ownedSharedSpaceCount < PLAN_LIMITS.free.ownedSharedSpaces
    ? { allowed: true }
    : { allowed: false, reason: "owned_space_cap" };
}

export interface SeatInput {
  kind: SpaceKind;
  activeMembers: number;
  /** Unexpired pending invitations reserve seats. */
  pendingInvites: number;
  pro: boolean;
  /** People in the owner's other active Free shared spaces (not Pro, not archived). */
  otherOwnedFreeSizes?: number[];
}

/**
 * People a space may hold. A Free space holds 4, or 2 when its owner already
 * has another active Free space with more than 2 people (6 in total).
 */
export function memberCap(pro: boolean, otherOwnedFreeSizes: readonly number[] = []): number {
  if (pro) return PLAN_LIMITS.pro.membersPerSharedSpace;
  const { membersPerSharedSpace: large, smallSpaceMembers: small } = PLAN_LIMITS.free;
  return otherOwnedFreeSizes.some((n) => n > small) ? small : large;
}

/** New invites only. Existing members are never removed when a space drops over cap. */
export function canInvite(s: SeatInput): GateResult {
  if (s.kind === "personal") return { allowed: false, reason: "personal_space_not_shareable" };
  return s.activeMembers + s.pendingInvites < memberCap(s.pro, s.otherOwnedFreeSizes)
    ? { allowed: true }
    : { allowed: false, reason: "member_cap" };
}

export type Capability =
  | "read"
  | "export"
  | "delete"
  | "core_write" // calendar, tasks, lists, shopping, notes, RSVP, polls, basic splits, comments
  | "premium_write"; // advanced shifts, meals/inventory, detailed budgets, templates…

/**
 * After expiry: data preserved; read/export/delete and existing core
 * collaboration continue; only premium writes stop.
 */
export function can(cap: Capability, pro: boolean): GateResult {
  if (cap === "premium_write" && !pro) return { allowed: false, reason: "pro_required" };
  return { allowed: true };
}
