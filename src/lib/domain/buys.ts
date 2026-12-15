/**
 * Grocery suggestions (WCW-069): what a space adds to its list again and again,
 * ranked by how often and how recently, minus what is already on the list.
 * Pure: the caller keeps the history (see src/lib/buys.ts) and passes the clock.
 */

export type BuyStat = { title: string; n: number; last: number };
export type BuyHistory = Record<string, BuyStat>; // key: lower-case title

const DAY = 86_400_000;
export const MAX_REMEMBERED = 60;
export const keyOf = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");

/** Adds titles to a history; drops the weakest when it grows past MAX_REMEMBERED. */
export function remember(h: BuyHistory, titles: string[], now: number): BuyHistory {
  const out = { ...h };
  for (const t of titles) {
    const title = t.trim().replace(/\s+/g, " ");
    if (!title || title.length > 60) continue;
    const k = keyOf(title);
    out[k] = { title, n: (out[k]?.n ?? 0) + 1, last: now };
  }
  const keys = Object.keys(out);
  if (keys.length > MAX_REMEMBERED) {
    keys.sort((a, b) => score(out[a], now) - score(out[b], now));
    for (const k of keys.slice(0, keys.length - MAX_REMEMBERED)) delete out[k];
  }
  return out;
}

/** How often, fading with a half-life of three weeks. */
const score = (s: BuyStat, now: number) => s.n * Math.pow(0.5, Math.max(0, now - s.last) / (21 * DAY));

/** The top suggestions not already on the list. Something added once is offered for a week,
 *  then only if it comes back, so a one-off ("birthday candles") doesn't stay forever. */
export function suggest(h: BuyHistory, onList: string[], now: number, max = 8): string[] {
  const open = new Set(onList.map(keyOf));
  return Object.entries(h)
    .filter(([k, s]) => !open.has(k) && (s.n >= 2 || now - s.last < 7 * DAY))
    .sort(([, a], [, b]) => score(b, now) - score(a, now) || b.last - a.last)
    .slice(0, max)
    .map(([, s]) => s.title);
}
