/**
 * Help search (WCW-206): finds help articles by their words in the reader's
 * language. Accents and case are ignored ("zrusit" finds "Zrušit"), and every
 * word typed must appear somewhere in the article. Titles rank above bodies.
 * No framework imports.
 */
export interface Searchable { id: string; title: string; text: string }

/** Lower case, no accents, single spaces: how both query and articles are compared. */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Articles matching every word of `query`, title matches first; all of them for an empty query. */
export function searchHelp<T extends Searchable>(items: readonly T[], query: string): T[] {
  const words = fold(query).split(" ").filter(Boolean);
  if (!words.length) return [...items];
  const scored = items
    .map((it, i) => {
      const title = fold(it.title);
      const all = `${title} ${fold(it.text)}`;
      if (!words.every((w) => all.includes(w))) return null;
      return { it, i, score: words.filter((w) => title.includes(w)).length };
    })
    .filter((x): x is { it: T; i: number; score: number } => x !== null);
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.map((x) => x.it);
}
