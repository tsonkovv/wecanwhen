/**
 * Opens a split bill as a mini receipt to share (WCW-228) from anywhere in the app: the message
 * after adding a cost, its menu, its form, the balance of a space. The sheet itself stands once in
 * the app's layout (components/app/costs/Receipt.tsx).
 */
import type { Currency } from "./domain/money";

/** One cost, or everything in a space that isn't even yet in one currency. */
export type ReceiptOf = { costId: string } | { spaceId: string; currency: Currency };

let show: ((of: ReceiptOf) => void) | null = null;

/** Called by the place that shows it. */
export function connectReceipt(fn: ((of: ReceiptOf) => void) | null) {
  show = fn;
}

export function openReceipt(of: ReceiptOf) {
  show?.(of);
}
