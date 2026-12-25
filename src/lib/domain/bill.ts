/**
 * A shared bill as a receipt (WCW-228): what it was, what it came to, and each person's part with
 * the person it goes to. It is for a picture people drop in their own chat: it says who pays whom,
 * never moves money and never calls it a debt (WCW-131). Pure: no framework imports.
 */
import type { Currency, SettlementRecord, Share } from "./money";

export interface BillRow { from: string; to: string; amountMinor: number }

export interface Bill {
  title: string;
  currency: Currency;
  /** What one cost came to, its day and who paid. Not on a receipt that evens out a whole space. */
  totalMinor?: number;
  date?: string;
  paidBy?: string;
  /** The payer's own part, so the rows and this always come to the total. */
  ownMinor: number;
  /** How many people it is split between. */
  ways: number;
  rows: BillRow[];
}

/** One cost. Null where nobody else has a part in it: a cost of one's own, or a treat, which keeps its price to itself. */
export function billOf(c: { title: string; currency: Currency; totalMinor: number; paidBy: string; shares: readonly Share[]; date: string; treat?: boolean }): Bill | null {
  const parts = c.shares.filter((x) => x.amountMinor > 0);
  const rows = parts.filter((x) => x.memberId !== c.paidBy).map((x) => ({ from: x.memberId, to: c.paidBy, amountMinor: x.amountMinor }));
  if (c.treat || !rows.length) return null;
  return {
    title: c.title, currency: c.currency, totalMinor: c.totalMinor, date: c.date, paidBy: c.paidBy,
    ownMinor: parts.find((x) => x.memberId === c.paidBy)?.amountMinor ?? 0,
    ways: parts.length,
    rows,
  };
}

/** Everything in a space that isn't even yet, as the fewest payments that settle it. */
export function evenOutBill(title: string, currency: Currency, payments: readonly SettlementRecord[]): Bill | null {
  if (!payments.length) return null;
  return { title, currency, ownMinor: 0, ways: 0, rows: payments.map(({ from, to, amountMinor }) => ({ from, to, amountMinor })) };
}

/** Whether two receipts say the same, whatever order their people stand in. */
export function sameBill(a: Bill | null, b: Bill | null): boolean {
  const plain = (x: Bill | null) => JSON.stringify(x && { ...x, rows: [...x.rows].sort((m, n) => m.from.localeCompare(n.from)) });
  return plain(a) === plain(b);
}
