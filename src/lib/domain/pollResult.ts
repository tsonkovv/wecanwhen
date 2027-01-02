/**
 * The story of a decided poll, for its shareable result card (WCW-146).
 * No framework imports.
 *
 * A decided poll is a small piece of group history: what was asked, what won,
 * how close it was and who picked it. This turns a poll into exactly that and
 * nothing more: the card holds only what everyone in the space already sees on
 * the poll (question, answers, votes), never anything else about the space.
 */

export interface ResultOption { id: string; label: string; votes: string[]; start?: number; end?: number }
export interface ResultPoll { question: string; confirmedOptionId?: string; options: ResultOption[] }

/** How the vote went, in one word the card turns into a line. */
export type Verdict =
  /** Everyone who voted picked the winner (two or more voters; some may have ticked other answers too). */
  | "unanimous"
  /** Won by a single vote. */
  | "close"
  /** The winner had as many votes as another answer: a person broke the tie. */
  | "tie"
  /** Another answer has more: somebody picked the smaller one, or votes came in after it was closed (WCW-251). */
  | "behind"
  /** Nobody voted; someone simply decided. */
  | "picked"
  /** A clear win by two or more. */
  | "clear";

export interface ResultRow { id: string; label: string; count: number; isWinner: boolean; voters: string[] }

export interface PollResult {
  question: string;
  winner: ResultRow;
  /** Winner first, then by votes (most first), then as the poll listed them. At most `maxRows`. */
  rows: ResultRow[];
  /** Answers left off the card. */
  more: number;
  verdict: Verdict;
  /** People who voted at all (a person counts once, however many answers they ticked). */
  voters: number;
  /** Votes on the winner and on the runner-up, for "3 to 2". */
  score: [number, number];
  /** Who picked the winner, in the order they voted. */
  pickedBy: string[];
  /** The winning time, when the poll was a date poll. */
  start?: number;
  end?: number;
}

/** The result of a decided poll, or null while it is still open (or its winner is gone). */
export function pollResult(p: ResultPoll, maxRows = 4): PollResult | null {
  const won = p.options.find((o) => o.id === p.confirmedOptionId);
  if (!won) return null;
  const order = new Map(p.options.map((o, i) => [o.id, i]));
  const all: ResultRow[] = p.options
    .map((o) => ({ id: o.id, label: o.label, count: o.votes.length, isWinner: o.id === won.id, voters: [...o.votes] }))
    .sort((a, b) => Number(b.isWinner) - Number(a.isWinner) || b.count - a.count || order.get(a.id)! - order.get(b.id)!);
  const winner = all[0];
  const runnerUp = all[1]?.count ?? 0;
  const voters = new Set(p.options.flatMap((o) => o.votes)).size;
  let verdict: Verdict;
  if (winner.count === 0) verdict = "picked";
  else if (winner.count === runnerUp) verdict = "tie";
  else if (winner.count < runnerUp) verdict = "behind";
  else if (voters >= 2 && winner.count === voters) verdict = "unanimous";
  else if (winner.count - runnerUp === 1 && runnerUp > 0) verdict = "close";
  else verdict = "clear";
  const rows = all.slice(0, Math.max(1, maxRows));
  return {
    question: p.question,
    winner,
    rows,
    more: all.length - rows.length,
    verdict,
    voters,
    score: [winner.count, runnerUp],
    pickedBy: winner.voters,
    start: won.start,
    end: won.end,
  };
}

/**
 * Tally marks for a count, the way people keep score on paper: groups of five
 * (four strokes and one across). [5, 5, 2] for 12. Past `max` the card writes
 * the number instead, so null.
 */
export function tallyGroups(n: number, max = 15): number[] | null {
  if (n > max) return null;
  const out: number[] = [];
  for (let left = n; left > 0; left -= 5) out.push(Math.min(5, left));
  return out;
}

/** Initials for a name ("Ana Maria" -> "AM", "sam" -> "S"); "?" for an empty name. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = [...parts[0]][0] ?? "";
  const last = parts.length > 1 ? [...parts[parts.length - 1]][0] ?? "" : "";
  return (first + last).toUpperCase();
}
