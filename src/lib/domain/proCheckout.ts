/**
 * Pro page side of the paywall plan (WCW-142, issue #273). No framework imports.
 * (The moments that open the Pro page live in proMoments.ts, WCW-140.)
 * - Which moment brought someone to the Pro page (`/app/pro?from=<moment>`), so
 *   opened checkouts can be counted per moment (server: count_checkout_opened).
 * - The honest trial timeline: Pro on today, a reminder two days before the end,
 *   back to Free on the last day with nothing lost.
 */
import type { ProExperimentState } from "./proExperiment";

/**
 * Moments that link to the Pro page with `?from=`: the Pro-moment sheets
 * (proMoments.ts, WCW-140) and the header's Pro chip.
 */
export const LINKED_MOMENTS = ["welcome", "joined", "open", "trial_ending", "trial_ended", "chip", "kept", "rota", "sunday", "limit", "gift_ended", "space_cap"] as const;
export type LinkedMoment = (typeof LINKED_MOMENTS)[number];
/** What the server counts: a linked moment, the exit offer, or "direct" when nothing linked here. */
export type CheckoutMoment = LinkedMoment | "exit" | "direct";

export function linkedMoment(search: string): LinkedMoment | null {
  const v = new URLSearchParams(search).get("from");
  return (LINKED_MOMENTS as readonly string[]).includes(v ?? "") ? (v as LinkedMoment) : null;
}

const DAY = 24 * 60 * 60 * 1000;
/** The reminder comes this many days before the trial ends (day 5 of 7). */
export const TRIAL_REMIND_BEFORE_DAYS = 2;

export interface TimelineStep {
  kind: "on" | "remind" | "free";
  /** Day of the trial, counted from 1 (the day it starts). */
  day: number;
  /** Where the trial is now: past steps are done, the next one is current. */
  status: "done" | "current" | "next";
}

/**
 * The three steps of the free Pro week for the space, or null when there is no
 * trial to explain (paid Pro, a trial that already ended, or no trial offered).
 * Before the trial starts, day 1 is "today".
 */
export function trialTimeline(s: ProExperimentState | null | undefined, paidPro: boolean, now: number): { today: number; days: number; steps: TimelineStep[] } | null {
  if (!s || paidPro || s.paid_pro) return null;
  const days = Math.max(1, s.trial_days || 7);
  let today = 1;
  if (s.trial) {
    const started = Date.parse(s.trial.started_at);
    const ends = Date.parse(s.trial.ends_at);
    if (!Number.isFinite(started) || !Number.isFinite(ends) || now >= ends) return null;
    today = Math.min(days, Math.max(1, Math.floor((now - started) / DAY) + 1));
  } else if (!s.can_start_trial) {
    return null;
  }
  const remind = Math.max(1, days - TRIAL_REMIND_BEFORE_DAYS);
  const raw: { kind: TimelineStep["kind"]; day: number }[] = [
    { kind: "on", day: 1 },
    { kind: "remind", day: remind },
    { kind: "free", day: days },
  ];
  // "Current" is the last step already reached; the ones before it are done.
  const reached = raw.filter((r) => r.day <= today).length - 1;
  const steps = raw.map((r, i) => ({ ...r, status: (i < reached ? "done" : i === reached ? "current" : "next") as TimelineStep["status"] }));
  return { today, days, steps };
}
