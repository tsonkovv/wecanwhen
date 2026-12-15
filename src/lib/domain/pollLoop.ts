/**
 * Polls that get decided (WCW-045, decision WCW-D59). No framework imports.
 *
 * Three small helpers close the loop on a poll:
 * - `pollState`: is the closing date past, who leads, is there one clear
 *   winner, and who hasn't voted yet.
 * - `nudgeText`: a ready-to-send message for the people who haven't voted,
 *   shared through the phone's own share sheet (nothing is sent by us).
 * - The winner is *suggested*, never confirmed by itself: confirming creates a
 *   calendar event, and two devices confirming on their own could disagree or
 *   double-book. One tap from a person keeps exactly one event (see
 *   `confirmPoll` in the store).
 */

export interface LoopOption { id: string; label: string; votes: string[] }
export interface LoopPoll { question: string; deadline?: string; confirmedOptionId?: string; options: LoopOption[] }

export interface PollState {
  /** The closing date ("YYYY-MM-DD") is before today: voting time is over. */
  closed: boolean;
  /** Options with the most votes (empty when nobody voted). */
  leaders: string[];
  /** The one option with the most votes, when there is no tie. */
  winner?: string;
  /** Member ids in the space who haven't voted on any option. */
  notVoted: string[];
  total: number;
}

/** Days are compared as ISO strings: "YYYY-MM-DD" sorts like a date. */
export function pollState(p: LoopPoll, memberIds: string[], today: string): PollState {
  const total = p.options.reduce((n, o) => n + o.votes.length, 0);
  const max = Math.max(0, ...p.options.map((o) => o.votes.length));
  const leaders = max > 0 ? p.options.filter((o) => o.votes.length === max).map((o) => o.id) : [];
  const voted = new Set(p.options.flatMap((o) => o.votes));
  return {
    closed: !!p.deadline && p.deadline < today,
    leaders,
    winner: leaders.length === 1 ? leaders[0] : undefined,
    notVoted: memberIds.filter((id) => !voted.has(id)),
    total,
  };
}

/** True when the poll needs someone to pick: closing date passed, not confirmed yet. */
export const needsDecision = (p: LoopPoll, today: string) => !p.confirmedOptionId && !!p.deadline && p.deadline < today;

/**
 * The nudge message. Names are joined naturally ("Mia, Sam and Alex"); with no
 * names it still reads well. `closes` is an already formatted day ("Thu 18
 * Dec") or undefined; `closedPast` says the date has gone by.
 */
export function nudgeText(question: string, names: string[], closes?: string, closedPast = false): string {
  const who = names.length === 0 ? "" : names.length === 1 ? `${names[0]}, ` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}, `;
  const q = question.trim().replace(/\s+/g, " ");
  const when = closes ? (closedPast ? ` Voting was meant to close ${closes}: last chance.` : ` Voting closes ${closes}.`) : "";
  return `${who ? `${who}still` : "Still"} need your vote on “${q}”.${when} Open WeCanWhen to vote.`;
}
