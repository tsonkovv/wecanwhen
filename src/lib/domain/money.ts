/**
 * Group expense ledger maths. Integer minor units only (cents, haléře).
 * Records money owed; never moves money (PRODUCT-CONTRACT.md).
 */
import { DROP_IT_IN } from "./dropFlag";

export type Currency = "CZK" | "EUR" | "USD" | "GBP" | "PLN";

export interface Money {
  amountMinor: number;
  currency: Currency;
}

export interface Share {
  memberId: string;
  amountMinor: number;
}

function assertMinor(n: number, label: string) {
  if (!Number.isSafeInteger(n)) throw new RangeError(`${label} must be an integer number of minor units`);
}

/**
 * Split by integer weights using the largest-remainder method.
 * Shares always sum exactly to the total. Ties on remainder are broken by
 * member order as given, so results are deterministic.
 */
export function splitByWeights(
  totalMinor: number,
  weights: { memberId: string; weight: number }[],
): Share[] {
  assertMinor(totalMinor, "total");
  if (totalMinor < 0) throw new RangeError("total must be non-negative");
  if (weights.length === 0) throw new RangeError("at least one member is required");
  const ids = new Set<string>();
  for (const w of weights) {
    if (ids.has(w.memberId)) throw new RangeError(`duplicate member ${w.memberId}`);
    ids.add(w.memberId);
    if (!Number.isSafeInteger(w.weight) || w.weight < 0) throw new RangeError("weights must be non-negative integers");
  }
  const weightSum = weights.reduce((s, w) => s + w.weight, 0);
  if (weightSum === 0) throw new RangeError("weights must not all be zero");

  const base = weights.map((w, i) => {
    const exact = totalMinor * w.weight;
    return { i, memberId: w.memberId, floor: Math.floor(exact / weightSum), rem: exact % weightSum };
  });
  let leftover = totalMinor - base.reduce((s, b) => s + b.floor, 0);
  const order = [...base].sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const b of order) {
    if (leftover === 0) break;
    if (weights[b.i].weight === 0) continue;
    b.floor += 1;
    leftover -= 1;
  }
  return base.map((b) => ({ memberId: b.memberId, amountMinor: b.floor }));
}

export function splitEqually(totalMinor: number, memberIds: string[]): Share[] {
  return splitByWeights(
    totalMinor,
    memberIds.map((memberId) => ({ memberId, weight: 1 })),
  );
}

/** Custom exact amounts: must add up to the total, or the split is rejected. */
export function validateCustomSplit(totalMinor: number, shares: Share[]): Share[] {
  assertMinor(totalMinor, "total");
  shares.forEach((s) => assertMinor(s.amountMinor, `share for ${s.memberId}`));
  if (shares.some((s) => s.amountMinor < 0)) throw new RangeError("shares must be non-negative");
  const sum = shares.reduce((s, x) => s + x.amountMinor, 0);
  if (sum !== totalMinor) throw new RangeError(`shares sum to ${sum}, expected ${totalMinor}`);
  return shares;
}

export interface ExpenseEntry {
  id: string;
  paidBy: string;
  currency: Currency;
  totalMinor: number;
  shares: Share[];
}

export interface SettlementRecord {
  from: string;
  to: string;
  currency: Currency;
  amountMinor: number;
}

/** Net balance per member for one currency. Positive = is owed money. */
export function balances(
  currency: Currency,
  expenses: ExpenseEntry[],
  settlements: SettlementRecord[] = [],
): Map<string, number> {
  const bal = new Map<string, number>();
  const add = (id: string, n: number) => bal.set(id, (bal.get(id) ?? 0) + n);
  for (const e of expenses) {
    if (e.currency !== currency) continue;
    validateCustomSplit(e.totalMinor, e.shares);
    add(e.paidBy, e.totalMinor);
    for (const s of e.shares) add(s.memberId, -s.amountMinor);
  }
  for (const s of settlements) {
    if (s.currency !== currency) continue;
    assertMinor(s.amountMinor, "settlement");
    add(s.from, s.amountMinor);
    add(s.to, -s.amountMinor);
  }
  return bal;
}

/**
 * Suggest who pays whom to clear balances (greedy, at most n-1 transfers).
 * Suggestions only; members record settlements made outside the app.
 */
export function suggestSettlements(currency: Currency, bal: Map<string, number>): SettlementRecord[] {
  const debtors = [...bal].filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const creditors = [...bal].filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const byAmount = (a: { id: string; v: number }, b: { id: string; v: number }) => b.v - a.v || a.id.localeCompare(b.id);
  debtors.sort(byAmount);
  creditors.sort(byAmount);
  const out: SettlementRecord[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].v, creditors[j].v);
    out.push({ from: debtors[i].id, to: creditors[j].id, currency, amountMinor: amt });
    debtors[i].v -= amt;
    creditors[j].v -= amt;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return out;
}

const MINOR_DIGITS: Record<Currency, number> = { CZK: 2, EUR: 2, USD: 2, GBP: 2, PLN: 2 };

export function formatMoney(m: Money, locale: string): string {
  const digits = MINOR_DIGITS[m.currency];
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: m.currency,
    // "23 €", not "23 EUR" (uk, bg have no € symbol of their own); USD keeps "US$" where the locale says so.
    currencyDisplay: m.currency === "EUR" || m.currency === "GBP" ? "narrowSymbol" : "symbol",
    minimumFractionDigits: m.amountMinor % 10 ** digits === 0 ? 0 : digits,
  }).format(m.amountMinor / 10 ** digits);
}

/** "36.50" for 3650: how a saved amount goes back into its field. */
export const amountText = (minor: number) => (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100));

const SIGN = `€|\\$|£|eur|czk|usd|gbp|kč|kc${DROP_IT_IN ? "|pln|zł|zl" : ""}`, SIGN_FIRST = new RegExp(`^(${SIGN})`, "i"), SIGN_LAST = new RegExp(`(${SIGN})$`, "i");
/**
 * Reads an amount the way people type it (Postel's law) into integer minor units,
 * or null when it can't be read without guessing. Accepts "12,50", "12.5",
 * "€ 1 234,50", "1,234.50", "1.234,50", "1'500", "120 Kč", "120,-".
 * A single separator followed by exactly three digits ("1.500", "1,500") is
 * grouping: 1500. More than two decimals, signs or stray letters give null.
 * Callers show the parsed amount back, so the person sees what was understood.
 */
export function parseAmountMinor(raw: string): number | null {
  let t = raw.normalize("NFKC").replace(/[\s\u00a0\u202f]/g, "");
  t = t.replace(SIGN_FIRST, "").replace(SIGN_LAST, "");
  t = t.replace(/[.,]-$/, ""); // "120,-"
  if (!/^\d[\d.,']*$/.test(t) || /[.,']$/.test(t)) return null;
  t = t.replace(/'/g, "");
  const lastDot = t.lastIndexOf("."), lastComma = t.lastIndexOf(",");
  let whole = t, frac = "";
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const group = dec === "." ? "," : ".";
    const i = t.lastIndexOf(dec);
    whole = t.slice(0, i);
    frac = t.slice(i + 1);
    if (whole.includes(dec) || !/^\d{1,3}([.,]\d{3})*$/.test(whole)) return null;
    whole = whole.split(group).join("");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const parts = t.split(sep);
    const groupsOk = /^\d{1,3}$/.test(parts[0]) && parts.slice(1).every((g) => g.length === 3);
    if (parts.length > 2) {
      if (!groupsOk) return null;
      whole = parts.join("");
    } else if (groupsOk && parts[0] !== "0") {
      whole = parts.join(""); // "1.500" = 1500
    } else {
      [whole, frac] = parts;
    }
  }
  if (frac.length > 2 || !/^\d+$/.test(whole) || !/^\d*$/.test(frac)) return null;
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}

/**
 * How a member figures in a space's money records, across every currency.
 * `open`: they still owe or are owed something. `history`: they appear in at
 * least one cost or recorded payment. Removing such a member would leave
 * balances that point at nobody, and the cloud database refuses it.
 */
export function moneyInvolvement(
  memberId: string,
  expenses: ExpenseEntry[],
  settlements: SettlementRecord[] = [],
): { open: boolean; history: boolean } {
  const history =
    expenses.some((e) => e.paidBy === memberId || e.shares.some((s) => s.memberId === memberId)) ||
    settlements.some((s) => s.from === memberId || s.to === memberId);
  if (!history) return { open: false, history };
  const currencies = new Set([...expenses.map((e) => e.currency), ...settlements.map((s) => s.currency)]);
  const open = [...currencies].some((c) => (balances(c, expenses, settlements).get(memberId) ?? 0) !== 0);
  return { open, history };
}
