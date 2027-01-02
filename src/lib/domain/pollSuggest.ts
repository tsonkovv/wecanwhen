/**
 * Anyone in the space can add an answer to an open poll (WCW-145): another place, another
 * idea, another time. The person who adds it votes for it. Pure: no framework imports.
 */
import type { EditableOption, EditablePoll } from "./pollEdit";

/** Answers a poll can grow to through suggestions (the New poll form stops at 8). */
export const MAX_POLL_OPTIONS = 12;
/** Same as the database check on poll_options.label. */
export const MAX_OPTION_LABEL = 80;

export type SuggestResult<P> =
  | { ok: true; poll: P; optionId: string; added: boolean }
  | { ok: false; reason: "decided" | "empty" | "full" };

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * The poll with `label` added and voted for by `voter`. An answer that is already there
 * (same words, or the same time) is not added twice: the voter's vote goes to it instead.
 */
export function suggestOption<P extends EditablePoll>(
  p: P,
  label: string,
  voter: string,
  newId: () => string,
  time?: { start: number; end: number },
): SuggestResult<P> {
  if (p.confirmedOptionId) return { ok: false, reason: "decided" };
  const text = label.trim().replace(/\s+/g, " ").slice(0, MAX_OPTION_LABEL);
  if (!text) return { ok: false, reason: "empty" };
  const twin = p.options.find((o) => (time && o.start === time.start && o.end === time.end) || same(o.label, text));
  if (twin) {
    const options = p.options.map((o) => (o.id !== twin.id || o.votes.includes(voter) ? o : { ...o, votes: [...o.votes, voter] }));
    return { ok: true, poll: { ...p, options }, optionId: twin.id, added: false };
  }
  if (p.options.length >= MAX_POLL_OPTIONS) return { ok: false, reason: "full" };
  const o: EditableOption = { id: newId(), label: text, votes: [voter], ...(time && time.end > time.start ? { start: time.start, end: time.end } : {}) };
  // Times stay in time order; other answers go at the end.
  const options = [...p.options, o];
  if (o.start !== undefined && p.options.every((x) => x.start !== undefined)) options.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  return { ok: true, poll: { ...p, options }, optionId: o.id, added: true };
}

/** A time answer is offered when every answer so far is a time: its length copies theirs. */
export function timeLength(p: EditablePoll): number | undefined {
  if (!p.options.length || !p.options.every((o) => o.start !== undefined && o.end !== undefined)) return undefined;
  return (p.options[0].end as number) - (p.options[0].start as number);
}
