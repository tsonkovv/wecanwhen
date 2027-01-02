/**
 * Opens a card to share from anywhere in the app: a split bill as a mini receipt (WCW-228), a plan as its
 * invitation (WCW-256), somebody's invite to a space (WCW-257), a poll's vote link (WCW-259), a week as a picture (WCW-262). From the message after adding or moving something, a menu, a form, another sheet. The sheets
 * themselves stand once in the app's layout (components/app/ShareCards.tsx).
 */
import type { Currency } from "./domain/money";

/** One cost, or everything in a space that isn't even yet in one currency. */
export type ReceiptOf = { costId: string } | { spaceId: string; currency: Currency };
/** A week from its first day on, or without one the week that is on. Without a space it asks whose, when there are several. */
export type WeekOf = { week: string | null; spaceId?: string };
/** Somebody in a space whom nobody has joined as yet. */
export type InviteOf = { spaceId: string; memberId: string };
export type CardOf = ReceiptOf | InviteOf | WeekOf | { planId: string } | { pollId: string };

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
export const openInvite = (spaceId: string, memberId: string) => open({ spaceId, memberId });
export const openVote = (pollId: string, then?: () => void) => open({ pollId }, then);
export const openWeekPicture = (of: Partial<WeekOf> = {}, then?: () => void) => open({ week: null, ...of }, then);
