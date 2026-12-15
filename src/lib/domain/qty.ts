/**
 * How many of a grocery item (WCW-069): the count at the start of a typed line
 * ("6 eggs", "2x milk", "3 ks rohlík") that the −/+ stepper and the quick amounts
 * change. Weights and volumes ("500 g flour") are amounts, not counts: no stepper.
 * Pure: no framework imports.
 */

const COUNT = /^(\d{1,3})\s*(?:x|×|ks|pcs|pc)?\s+(?=\S)/i;
const AMOUNT = /^\d+(?:[.,]\d+)?\s*(?:kg|g|dkg|l|ml|dl|lb|oz|pack|packs|bal|balení)\s+/i;

export const QTY_MAX = 99;
/** One tap for the amounts people buy most: a pair, half a dozen, a dozen. */
export const QTY_PRESETS = [2, 6, 12] as const;

/** The count a line starts with (1 when it has none), or null when it starts with a weight or volume. */
export function countOf(line: string): number | null {
  const t = line.trim();
  if (AMOUNT.test(t)) return null;
  const m = t.match(COUNT);
  return m ? Math.max(1, Math.min(QTY_MAX, Number(m[1]))) : 1;
}

/** The line with its count set to n ("eggs" → "6 eggs"; back to 1 drops the number). */
export function withCount(line: string, n: number): string {
  const t = line.trim();
  const name = t.replace(COUNT, "");
  const k = Math.max(1, Math.min(QTY_MAX, Math.round(n)));
  return k === 1 ? name : `${k} ${name}`;
}
