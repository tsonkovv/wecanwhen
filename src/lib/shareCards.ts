/**
 * Opens a picture card to share from anywhere in the app: a split bill as a mini receipt (WCW-228), a plan as its
 * invitation (WCW-256). From the message after adding or moving something, a menu, a form, another sheet. The sheets
 * themselves stand once in the app's layout (components/app/ShareCards.tsx).
 */
import type { Currency } from "./domain/money";

/** One cost, or everything in a space that isn't even yet in one currency. */
export type ReceiptOf = { costId: string } | { spaceId: string; currency: Currency };
export type CardOf = ReceiptOf | { planId: string };

let show: ((of: CardOf, then?: () => void) => void) | null = null;

/** Called by the place that shows them. */
export function connectCards(fn: typeof show) {
  show = fn;
}

/** `then`: once it is closed again, or couldn't open. */
const open = (of: CardOf, then?: () => void) => {
  if (show) show(of, then);
  else then?.();
};
export const openReceipt = (of: ReceiptOf, then?: () => void) => open(of, then);
export const openPlanCard = (planId: string) => open({ planId });
