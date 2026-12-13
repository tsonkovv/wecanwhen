/**
 * Plan policy from PRODUCT-CONTRACT.md (business hypothesis, pending founder
 * approval — change only through a DECISIONS.md record).
 *
 * Server-authoritative: the client may call these for UI hints, but every
 * gated write must be re-checked on the server against reconciled billing state.
 */

export const PLAN_LIMITS = {
  free: { ownedSharedSpaces: 2, membersPerSharedSpace: 8 },
  pro: { membersPerSharedSpace: 25 },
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
  /** Reconciled status for this space's sponsor subscription. */
  status: SubscriptionStatus;
  /** End of the paid/trial period (epoch ms). */
  currentPeriodEnd?: number;
  /** Founder legacy grant, original private household only (D005). */
  legacyGrant?: boolean;
  /** Refunded or revoked by provider — overrides everything except legacy. */
  revoked?: boolean;
}

/** Grace window for past_due before premium writes stop (proposal; needs CEO/founder sign-off). */
export const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export function isProActive(e: SpaceEntitlementInput, now: number): boolean {
  if (e.legacyGrant) return true;
  if (e.revoked) return false;
  switch (e.status) {
    case "trialing":
    case "active":
      return true;
    case "past_due":
      return e.currentPeriodEnd !== undefined && now < e.currentPeriodEnd + PAST_DUE_GRACE_MS;
    case "canceled":
      // cancel-at-period-end keeps access until the period ends
      return e.currentPeriodEnd !== undefined && now < e.currentPeriodEnd;
    default:
      return false;
  }
}

export type SpaceKind = "personal" | "couple" | "household" | "family" | "friends" | "travel" | "custom";

export interface GateResult {
  allowed: boolean;
  reason?: "owned_space_cap" | "member_cap" | "pro_required" | "personal_space_not_shareable";
}

/** Free ownership cap blocks creating, never joining. Personal space doesn't count. */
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
}

export function memberCap(pro: boolean): number {
  return pro ? PLAN_LIMITS.pro.membersPerSharedSpace : PLAN_LIMITS.free.membersPerSharedSpace;
}

/** New invites only. Existing members are never removed when a space drops over cap. */
export function canInvite(s: SeatInput): GateResult {
  if (s.kind === "personal") return { allowed: false, reason: "personal_space_not_shareable" };
  return s.activeMembers + s.pendingInvites < memberCap(s.pro)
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
