/**
 * Pro page side of the paywall plan (WCW-142, issue #273). No framework imports.
 * (The moments that open the Pro page live in proMoments.ts, WCW-140.)
 * - Which moment brought someone to the Pro page (`/app/pro?from=<moment>`), so
 *   opened checkouts can be counted per moment (server: count_checkout_opened).
 * - The free trial in real dates: when the reminder comes and when the space is
 *   Free again, the same for the Pro page and every offer.
 */
import { daysBetween, type ProExperimentState } from "./proExperiment";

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
/** The reminder comes when this many days are left: on day 6 of 7. */
export const TRIAL_REMIND_BEFORE_DAYS = 2;

export interface TrialDays {
  /** The trial's length: that many days with Pro, counted from 1. */
  days: number;
  /** The day of the trial it is now; 1 before it starts. */
  today: number;
  /** The day the reminder comes. */
  remind: number;
  /** The start of that calendar day: from then on the reminder is due. */
  remindAt: number;
  /** The space is Free again from this moment: on day `days + 1`, at the hour the trial started. */
  endsAt: number;
  running: boolean;
}

/**
 * The free Pro days of a space in real dates (WCW-252), or null when there is no trial to explain
 * (paid Pro, a trial that already ended, or none on offer). The Pro page said "Day 7: goes back to
 * Free" and its reminder "Day 5", the offer sheets day 6, while the server gives seven whole days.
 */
export function trialDays(s: ProExperimentState | null | undefined, paidPro: boolean, now: number): TrialDays | null {
  if (!s || paidPro || s.paid_pro) return null;
  const days = Math.max(1, s.trial_days || 7);
  let start = now;
  let endsAt = now + days * DAY;
  if (s.trial) {
    start = Date.parse(s.trial.started_at);
    endsAt = Date.parse(s.trial.ends_at);
    if (!Number.isFinite(start) || !Number.isFinite(endsAt) || now >= endsAt) return null;
  } else if (!s.enabled || s.variant !== "trial" || !s.can_start_trial) {
    return null;
  }
  return {
    days,
    today: Math.min(days, Math.max(1, daysBetween(start, now) + 1)),
    remind: remindDay(days),
    remindAt: remindFrom(endsAt),
    endsAt,
    running: !!s.trial,
  };
}

/** The day of the trial on which two days are left: this one and the last. */
export const remindDay = (days: number) => Math.max(1, days - TRIAL_REMIND_BEFORE_DAYS + 1);

/**
 * The date the strip names and the moment the reminder is due, in one (WCW-252): the start of the calendar day two
 * before the last. Counted in whole 24 hours, it came a day later to everybody who opens the app earlier in the day
 * than they started the trial.
 */
export function remindFrom(endsAt: number): number {
  const d = new Date(endsAt);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - TRIAL_REMIND_BEFORE_DAYS).getTime();
}
