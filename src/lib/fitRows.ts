/**
 * Which chips start past the last row there is room for (WCW-219), worked out from one look at
 * them with every chip out. Leaving a later chip out never moves the ones before it, so there is
 * no need to hide them one by one and let the browser lay the page out again after each: with
 * the ideas under To do and Shopping that was some twenty layouts on every tap on Today.
 */
export type Placed = { top: number; left: number; width: number };

/**
 * True for every chip that has to go. The first always stays. `pinLast` keeps the last one too
 * (an "Another pattern…" way out): the ideas before it go until it fits behind them.
 */
export function leftOut(chips: Placed[], room: { width: number; gap: number }, rows: number, pinLast = false): boolean[] {
  const tops = [...new Set(chips.map((c) => c.top))];
  if (tops.length <= rows) return chips.map(() => false);
  const row = (c: Placed) => tops.indexOf(c.top) + 1;
  if (!pinLast) return chips.map((c, i) => i > 0 && row(c) > rows);
  const last = chips[chips.length - 1];
  let keep = chips.length - 2;
  for (; keep > 0; keep--) {
    const c = chips[keep];
    const beside = c.left + c.width + room.gap + last.width <= room.width;
    if (row(c) + (beside ? 0 : 1) <= rows) break;
  }
  return chips.map((_, i) => i > keep && i < chips.length - 1);
}
