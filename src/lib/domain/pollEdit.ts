/**
 * Changing a poll after people voted, and polls whose votes stay hidden until you vote
 * (WCW-069 step 7). Pure: no framework imports.
 */

export interface EditableOption { id: string; label: string; start?: number; end?: number; votes: string[] }
export interface EditablePoll { question: string; deadline?: string; hidden?: boolean; confirmedOptionId?: string; options: EditableOption[] }

/** One row of the edit form: the option it came from (if any) and its text now. */
export interface OptionDraft { from?: string; label: string }

/**
 * The poll as edited. An option whose words are unchanged keeps its id, votes and time;
 * a reworded one is a new option (new id, no votes: people voted for the old words);
 * a removed one goes with its votes. `cleared` counts the votes lost that way.
 */
export function applyPollEdit<P extends EditablePoll>(
  p: P,
  question: string,
  drafts: OptionDraft[],
  deadline: string | undefined,
  newId: () => string,
): { poll: P; cleared: number } {
  const old = new Map(p.options.map((o) => [o.id, o]));
  const kept = new Set<string>();
  const options: EditableOption[] = [];
  for (const d of drafts) {
    const label = d.label.trim();
    if (!label) continue;
    const was = d.from ? old.get(d.from) : undefined;
    if (was && was.label.trim() === label && !kept.has(was.id)) {
      kept.add(was.id);
      options.push(was);
    } else options.push({ id: newId(), label, votes: [] });
  }
  const cleared = p.options.filter((o) => !kept.has(o.id)).reduce((n, o) => n + o.votes.length, 0);
  return { poll: { ...p, question: question.trim(), deadline, options }, cleared };
}

/** Votes on the options a draft rewords or removes: what saving it would clear. */
export function votesClearedBy(p: EditablePoll, drafts: OptionDraft[]): number {
  return applyPollEdit(p, p.question, drafts, p.deadline, () => "").cleared;
}

/**
 * Hidden poll: what others picked stays out of sight until you have voted yourself.
 * Shown anyway once the poll is decided or voting has closed (then it is a result).
 */
export function votesHidden(p: EditablePoll, me: string, today: string): boolean {
  if (!p.hidden || p.confirmedOptionId) return false;
  if (p.deadline && p.deadline < today) return false;
  return !p.options.some((o) => o.votes.includes(me));
}
