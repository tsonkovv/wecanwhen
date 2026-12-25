/**
 * A page that is a stack of cards, in the order each person puts them: Today (WCW-057) and
 * Budget (WCW-227). Pure: no React, no storage. The chosen layout lives in device prefs
 * (./prefs.ts), never in shared data, so arranging a page changes nothing for anyone else.
 */
export interface CardLayout<T extends string> { order: T[]; hidden: T[] }

/** Cards to draw, in order, minus hidden ones and those whose feature is off. */
export function visibleCards<T extends string>(l: CardLayout<T>, unavailable: readonly T[] = []): T[] {
  return l.order.filter((c) => !l.hidden.includes(c) && !unavailable.includes(c));
}

/** Move a shown card from one position to another among the shown cards. */
export function moveShown<T extends string>(l: CardLayout<T>, shown: T[], from: number, to: number): CardLayout<T> {
  if (from === to || from < 0 || to < 0 || from >= shown.length || to >= shown.length) return l;
  const next = [...shown];
  const [c] = next.splice(from, 1);
  next.splice(to, 0, c);
  // Rebuild the full order: shown cards in their new order, the rest after them as they were.
  const rest = l.order.filter((x) => !next.includes(x));
  return { order: [...next, ...rest], hidden: l.hidden };
}

export function hideCard<T extends string>(l: CardLayout<T>, c: T): CardLayout<T> {
  return l.hidden.includes(c) ? l : { order: l.order, hidden: [...l.hidden, c] };
}

/** Show a card again, at the bottom of the shown ones. */
export function showCard<T extends string>(l: CardLayout<T>, c: T): CardLayout<T> {
  if (!l.hidden.includes(c)) return l;
  const shown = l.order.filter((x) => !l.hidden.includes(x));
  const rest = l.order.filter((x) => l.hidden.includes(x) && x !== c);
  return { order: [...shown, c, ...rest], hidden: l.hidden.filter((x) => x !== c) };
}
