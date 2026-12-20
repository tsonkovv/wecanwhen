/**
 * Paywall (A) vs free Pro trial (B), WCW-060 / WCW-D68. Off by default.
 *
 * The server decides everything (supabase/migrations/*_pro_experiment.sql):
 * which variant a shared space is in, whether a trial may start, when it
 * ends. This module only turns that answer into what the screen shows. No
 * framework imports: tested in proExperiment.test.ts.
 */

import { msg } from "../i18n/msg";
export type ProVariant = "paywall" | "trial";

export const PRO_STEPS = [
  "paywall_shown",
  "see_pro_tapped",
  "trial_offer_shown",
  "trial_ending_shown",
  "trial_ended_shown",
  "checkout_opened",
  // Pro moments (WCW-140): which unasked sheet showed, and trials started from it.
  "moment_welcome_shown",
  "moment_joined_shown",
  "moment_open_shown",
  "moment_trial_ending_shown",
  "moment_trial_ended_shown",
  "moment_welcome_started",
  "moment_joined_started",
  "moment_open_started",
  "pro_chip_tapped",
  // Contextual triggers (WCW-189): paywall_view / dismiss / trial_start per trigger, and dismissals of every moment.
  "moment_kept_shown",
  "moment_rota_shown",
  "moment_sunday_shown",
  "moment_limit_shown",
  "moment_kept_started",
  "moment_rota_started",
  "moment_sunday_started",
  "moment_limit_started",
  "moment_welcome_dismissed",
  "moment_joined_dismissed",
  "moment_open_dismissed",
  "moment_trial_ending_dismissed",
  "moment_trial_ended_dismissed",
  "moment_kept_dismissed",
  "moment_rota_dismissed",
  "moment_sunday_dismissed",
  "moment_limit_dismissed",
  // Gifted Pro ending / ended (WCW-194).
  "moment_gift_ending_shown",
  "moment_gift_ended_shown",
  "moment_gift_ending_dismissed",
  "moment_gift_ended_dismissed",
  // Third shared space (WCW-202, WCW-D120 M3).
  "moment_space_cap_shown",
  "moment_space_cap_started",
  "moment_space_cap_dismissed",
] as const;
/** Steps a browser may count. "trial_started" is counted by the server. */
export type ProStep = (typeof PRO_STEPS)[number];

export interface ProExperimentState {
  space_id: string;
  enabled: boolean;
  variant: ProVariant | null;
  trial_days: number;
  paid_pro: boolean;
  can_start_trial: boolean;
  trial: null | { started_at: string; ends_at: string; active: boolean };
}

const DAY = 24 * 60 * 60 * 1000;
/** The days-left line appears from this many days before the end. */
export const TRIAL_ENDING_DAYS = 3;

export type TrialPhase =
  | { phase: "none" }
  | { phase: "active"; daysLeft: number; endsAt: number }
  | { phase: "ending"; daysLeft: number; endsAt: number }
  | { phase: "ended"; endedAt: number };

/** Days are counted up: 3 days and 1 hour left reads as "4 days". */
export function trialPhase(trial: ProExperimentState["trial"], now: number): TrialPhase {
  if (!trial) return { phase: "none" };
  const endsAt = Date.parse(trial.ends_at);
  if (!Number.isFinite(endsAt)) return { phase: "none" };
  if (now >= endsAt) return { phase: "ended", endedAt: endsAt };
  const daysLeft = Math.max(1, Math.ceil((endsAt - now) / DAY));
  return daysLeft <= TRIAL_ENDING_DAYS ? { phase: "ending", daysLeft, endsAt } : { phase: "active", daysLeft, endsAt };
}

/** True while the space should be treated as Pro because of a running trial. */
export function trialActive(s: ProExperimentState | null | undefined, now: number): boolean {
  if (!s?.trial) return false;
  const p = trialPhase(s.trial, now).phase;
  return p === "active" || p === "ending";
}

/**
 * What a locked Pro feature shows in this space.
 * - "open": the space has Pro (paid or trial), nothing to show.
 * - "trial_offer": variant B, an owner/admin can start the trial.
 * - "paywall": everything else (variant A, a member who can't start it,
 *   a trial already used, or the experiment off).
 */
export type LockedFeatureView = "open" | "trial_offer" | "paywall";

export function lockedFeatureView(s: ProExperimentState | null | undefined, paidPro: boolean, now: number): LockedFeatureView {
  if (paidPro || s?.paid_pro || trialActive(s, now)) return "open";
  if (s?.enabled && s.variant === "trial" && s.can_start_trial) return "trial_offer";
  return "paywall";
}

/** The quiet status line for a space: only for trials that are ending or have ended, never paid Pro. */
export type TrialLine =
  | null
  | { kind: "ending"; text: string; daysLeft: number }
  | { kind: "ended"; text: string };

export function trialLine(s: ProExperimentState | null | undefined, paidPro: boolean, now: number): TrialLine {
  if (!s?.trial || paidPro || s.paid_pro) return null;
  const p = trialPhase(s.trial, now);
  if (p.phase === "ending") return { kind: "ending", daysLeft: p.daysLeft, text: p.daysLeft === 1 ? "Last day of Pro." : `${p.daysLeft} days of Pro left.` };
  // The ended note stays for a week, then the space is simply Free.
  if (p.phase === "ended" && now - p.endedAt < 7 * DAY)
    return { kind: "ended", text: msg("Your Pro trial ended. Everything you made is still here.") };
  return null;
}

/** Validates the server answer; anything unexpected reads as "experiment off". */
export function parseExperimentState(x: unknown): ProExperimentState | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.space_id !== "string" || typeof o.enabled !== "boolean") return null;
  const variant = o.variant === "paywall" || o.variant === "trial" ? o.variant : null;
  let trial: ProExperimentState["trial"] = null;
  const t = o.trial as Record<string, unknown> | null | undefined;
  if (t && typeof t.started_at === "string" && typeof t.ends_at === "string")
    trial = { started_at: t.started_at, ends_at: t.ends_at, active: t.active === true };
  return {
    space_id: o.space_id,
    enabled: o.enabled,
    variant,
    trial_days: typeof o.trial_days === "number" ? o.trial_days : 7,
    paid_pro: o.paid_pro === true,
    can_start_trial: o.can_start_trial === true,
    trial,
  };
}
