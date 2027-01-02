/**
 * Changing a poll after people voted, and polls whose votes stay hidden until you vote
 * (WCW-069 step 7). Pure: no framework imports.
 */

export interface EditableOption { id: string; label: string; start?: number; end?: number; votes: string[] }
export interface EditablePoll { question: string; deadline?: string; hidden?: boolean; confirmedOptionId?: string; options: EditableOption[] }

/** One row of the edit form: the option it came from (if any) and its text now. */
export interface OptionDraft { from?: string; label: string; /** the time it had, when it comes back into the poll */ start?: number; end?: number }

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
    } else options.push({ id: newId(), label, votes: [], ...(d.start === undefined ? {} : { start: d.start, end: d.end }) });
  }
  const cleared = p.options.filter((o) => !kept.has(o.id)).reduce((n, o) => n + o.votes.length, 0);
  return { poll: { ...p, question: question.trim(), deadline, options }, cleared };
}

/**
 * What the edit form says, on the poll as it is now (WCW-253). While the form was open somebody else may have added
 * an answer, taken one out or reworded something: only what was changed in the form changes, as with a late edit.
 * Where that would leave fewer than the two answers a poll needs, those the form shows stay, each with its time.
 */
export function sinceOpened(opened: EditablePoll, now: EditablePoll, question: string, drafts: OptionDraft[], deadline: string | undefined) {
  const had = new Map(opened.options.map((o) => [o.id, o.label.trim()]));
  const here = new Set(now.options.map((o) => o.id));
  const came = now.options.filter((o) => !had.has(o.id)).map((o): OptionDraft => ({ from: o.id, label: o.label }));
  const shown = drafts.map((d): OptionDraft => {
    const o = d.from && !here.has(d.from) ? opened.options.find((x) => x.id === d.from) : undefined;
    return o?.start !== undefined && o.label.trim() === d.label.trim() ? { ...d, start: o.start, end: o.end } : d;
  });
  const left = [...drafts.filter((d) => !d.from || here.has(d.from) || had.get(d.from) !== d.label.trim()), ...came];
  return {
    question: question.trim() === opened.question.trim() ? now.question : question,
    deadline: deadline === opened.deadline ? now.deadline : deadline,
    drafts: left.filter((d) => d.label.trim()).length < 2 ? [...shown, ...came] : left,
  };
}

/** Takes one change of a poll back, from `before` to `after`, and leaves what others did to it since (WCW-253). */
export function undoPollEdit<P extends EditablePoll>(before: P, after: P, now: P): P {
  const byId = (p: EditablePoll) => new Map(p.options.map((o) => [o.id, o]));
  const was = byId(before), made = byId(after), here = byId(now);
  const options = [
    // One this change took out comes back whole. On the others only the votes it gave or took go back.
    ...before.options.filter((o) => here.has(o.id) || !made.has(o.id)).map((o) => {
      const h = here.get(o.id), m = made.get(o.id)?.votes ?? [];
      return h ? { ...o, votes: [...h.votes.filter((v) => o.votes.includes(v) || !m.includes(v)), ...o.votes.filter((v) => !m.includes(v) && !h.votes.includes(v))] } : o;
    }),
    ...now.options.filter((o) => !was.has(o.id) && !made.has(o.id)),
  ];
  const { deadline: _now, ...rest } = now;
  void _now;
  const deadline = now.deadline === after.deadline ? before.deadline : now.deadline;
  return { ...rest, question: now.question === after.question ? before.question : now.question, ...(deadline ? { deadline } : {}), options } as P;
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
