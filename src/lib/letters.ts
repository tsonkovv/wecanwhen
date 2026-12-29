/**
 * Which letters two words share, in order (WCW-255): "Share with Home" and "Shared" have "Share"
 * in common. Those slide to their new place, the rest fades. A single letter that happens to be in
 * both flying across a button looks like a mistake, so only pieces of two or more count.
 */
export type Kept = { from: number; to: number; length: number };

export function sharedLetters(before: string, after: string): Kept[] {
  const a = [...before], b = [...after];
  // The longest run they share from each pair of places on, then the longest set of runs in order.
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const run = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    run[i]![j] = a[i] === b[j] ? run[i + 1]![j + 1]! + 1 : 0;
    const n = run[i]![j]!;
    best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, n > 1 ? n * n + best[i + n]![j + n]! : 0);
  }
  const kept: Kept[] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    const n = run[i]![j]!;
    if (n > 1 && best[i]![j] === n * n + best[i + n]![j + n]!) { kept.push({ from: i, to: j, length: n }); i += n; j += n; }
    else if (best[i + 1]![j] === best[i]![j]) i++;
    else if (best[i]![j + 1] === best[i]![j]) j++;
    else break;
  }
  return kept;
}
