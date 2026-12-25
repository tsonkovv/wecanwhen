/**
 * Opens a split bill as a mini receipt to share (WCW-228) from anywhere in the app: the message
 * after adding a cost, its menu, its form, the balance of a space. The sheet itself stands once in
 * the app's layout (components/app/costs/Receipt.tsx).
 */
import type { Currency } from "./domain/money";

/** One cost, or everything in a space that isn't even yet in one currency. */
export type ReceiptOf = { costId: string } | { spaceId: string; currency: Currency };

let show: ((of: ReceiptOf, then?: () => void) => void) | null = null;

/** Called by the place that shows it. */
export function connectReceipt(fn: typeof show) {
  show = fn;
}

/** `then`: once it is closed again, or couldn't open. */
export function openReceipt(of: ReceiptOf, then?: () => void) {
  if (show) show(of, then);
  else then?.();
}
