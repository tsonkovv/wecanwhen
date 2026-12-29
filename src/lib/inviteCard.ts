/** Pure helpers for the invitation card (WCW-066), kept apart so they test without the DOM. */

/** A small number from the card's id: the same card always gets the same stamp angle and pen line. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A highlighter stroke, drawn by hand: top and bottom edges wobble, never a clean rectangle. Fewer wobbles under a short word, or it looks torn. */
export function strokePath(seed: string, letters = 99): string {
  const rnd = seeded(seed);
  const steps = letters < 10 ? 3 : 8;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = (100 * i) / steps;
    top.push(`${x.toFixed(1)} ${(1 + rnd() * 3).toFixed(1)}`);
    bottom.push(`${(100 - x).toFixed(1)} ${(16 + rnd() * 4).toFixed(1)}`);
  }
  return `M${top.join(" L")} L${bottom.join(" L")} Z`;
}
