/**
 * Contextual Pro offers (WCW-189, WCW-D111): the app calls `offerPro` right
 * after an aha moment; ProMoments (mounted once in the app shell) asks the
 * registry in src/lib/domain/proMoments.ts whether an offer may show.
 * Calling it never shows anything by itself, so callers don't need to know
 * the rules.
 *
 * Rollback: set the repository variable NEXT_PUBLIC_PRO_TRIGGERS=off and
 * release again. The offers before then (WCW-D93) work as before; no data
 * changes either way.
 */
import { proTriggersOn, type ProTrigger } from "./domain/proMoments";

// Static property access so Next.js inlines the value at build time.
export const PRO_TRIGGERS_ON = proTriggersOn(process.env.NEXT_PUBLIC_PRO_TRIGGERS);

export const PRO_TRIGGER_EVENT = "wcw-pro-trigger";
export interface ProTriggerDetail {
  trigger: ProTrigger;
  spaceId?: string | null;
  /** Wait before asking, so a celebration or a closing sheet finishes first. */
  delayMs?: number;
}

export function offerPro(trigger: ProTrigger, spaceId?: string | null, delayMs?: number): void {
  if (!PRO_TRIGGERS_ON || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ProTriggerDetail>(PRO_TRIGGER_EVENT, { detail: { trigger, spaceId, delayMs } }));
}

export const PRO_CALL_OFF_EVENT = "wcw-pro-trigger-off";
/** What led to an offer was a slip (WCW-261): one that still waits for its moment isn't made. */
export function callOffPro(trigger: ProTrigger): void {
  if (!PRO_TRIGGERS_ON || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ProTrigger>(PRO_CALL_OFF_EVENT, { detail: trigger }));
}
