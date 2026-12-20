/**
 * What the Pro page says at the money moment (WCW-184, Muse P0-2): renewal,
 * cancelling, trial, withdrawal and refunds. Every sentence here is copied word
 * for word from /terms as merged in PR 336 (WCW-183, WCW-D107); nothing is
 * paraphrased or added. checkoutTerms.test.ts fails if /terms changes and a
 * sentence here no longer matches it, so the two can't drift apart.
 * English is the key; the app shows it through tr(). No framework imports.
 */
import { msg } from "../i18n/msg";
import type { PaidIntent } from "./planIntent";

export interface TermsRow {
  /** Row heading at checkout. */
  label: string;
  /** Sentences quoted from /terms, in order. */
  quotes: string[];
  /** Where on /terms the full text is. */
  anchor: "lifetime" | "withdrawal" | "refunds" | "pro";
}

export const QUOTE = {
  trial: msg("Every shared space can try Pro free for 7 days, without a card; when the trial ends, nothing is charged and the space goes back to Free."),
  renews: msg("Monthly and yearly Pro renew automatically at the end of each period until you cancel."),
  cancel: msg("You can cancel at any time in Manage billing; Pro stays on until the end of the period you paid for and is not charged again."),
  foundingKept: msg("A founding yearly price stays the same for as long as the subscription runs without a break."),
  lifetimeWhat: msg("A one-time payment gives one shared group Pro for as long as we run WeCanWhen, with no renewals."),
  lifetime: msg("It can’t be moved to another group."),
  lifetimeRefund: msg("If you ask within 14 days of buying and haven’t used the Pro features yet, we refund it in full."),
  withdraw: msg("If you buy Pro as a consumer in the EU, you may withdraw from the purchase within 14 days of the day you buy it, without giving a reason."),
  withdrawKeep: msg("If you then withdraw within the 14 days, we may keep a proportionate amount for the days you already had Pro."),
  renewalRefund: msg("After the 14 days for withdrawal, we don’t refund renewal charges, in full or for the unused part of the period, except where the law or these terms say so."),
  twice: msg("A charge taken twice, by mistake or without your permission is always refunded in full."),
  dataStays: msg("If Pro ends, your data stays: nobody is removed and nothing is deleted, and you keep read, export and delete access."),
} as const;

/**
 * The rows for one plan. `founding` is true when the yearly plan is sold at the
 * founding price. The lifetime pass has no renewal or cancel row: it doesn't renew.
 */
export function checkoutTerms(plan: PaidIntent, founding = false): TermsRow[] {
  if (plan === "lifetime") {
    return [
      { label: msg("Payment"), quotes: [QUOTE.lifetimeWhat, QUOTE.lifetime], anchor: "lifetime" },
      { label: msg("Withdrawal and refunds"), quotes: [QUOTE.lifetimeRefund, QUOTE.twice], anchor: "lifetime" },
    ];
  }
  return [
    { label: msg("Renewal"), quotes: [QUOTE.renews, ...(plan === "annual" && founding ? [QUOTE.foundingKept] : [])], anchor: "pro" },
    { label: msg("Cancel"), quotes: [QUOTE.cancel, QUOTE.dataStays], anchor: "pro" },
    { label: msg("Withdrawal and refunds"), quotes: [QUOTE.withdraw, QUOTE.withdrawKeep, QUOTE.renewalRefund, QUOTE.twice], anchor: "refunds" },
  ];
}
