/**
 * 10-second partner answer (roadmap 2026-12-20, A1). Whoever opens a Free Together
 * link answers with one or two chips ("Evenings", "The weekend"…) instead of tapping
 * a grid; the grid stays one tap away for exact days. A chip is a set of blocks of
 * the link's days (see ./together.ts: 4 blocks a day, morning → late night).
 *
 * The answer in progress is kept on the answering device only (draft), so leaving
 * the page and coming back to the same link picks up where they were.
 * No framework imports.
 */
import { PARTS } from "./together";

export const ANSWER_CHIPS = ["evenings", "weekend", "mornings", "afternoons", "late"] as const;
export type AnswerChip = (typeof ANSWER_CHIPS)[number];

const weekday = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const isWeekend = (iso: string) => [0, 6].includes(weekday(iso));
/** Friday and Saturday night count as weekend evenings, so Fri evening is in "The weekend". */
const weekendEvening = (iso: string) => weekday(iso) === 5;

/** Block indexes a chip stands for on these days. */
export function chipBlocks(days: string[], chip: AnswerChip): number[] {
  const n = PARTS.length;
  const out: number[] = [];
  days.forEach((iso, d) => {
    const at = (k: number) => out.push(d * n + k);
    switch (chip) {
      case "evenings": at(2); break;
      case "weekend":
        if (isWeekend(iso)) [0, 1, 2].forEach(at);
        else if (weekendEvening(iso)) at(2);
        break;
      case "mornings": at(0); break;
      case "afternoons": at(1); break;
      case "late": at(3); break;
    }
  });
  return out;
}

/** Chips worth offering for these days: on a weekends-only link "The weekend" says nothing, and one whose times are all `ended` neither (WCW-247). */
export function chipsFor(days: string[], ended: boolean[] = []): AnswerChip[] {
  return ANSWER_CHIPS.filter((c) => chipBlocks(days, c).some((i) => !ended[i]) && !(c === "weekend" && days.every(isWeekend)));
}

/** The free blocks the picked chips give, on top of exact taps made in the grid. */
export function freeFrom(days: string[], chips: AnswerChip[], taps: boolean[]): boolean[] {
  const free = Array.from({ length: days.length * PARTS.length }, (_, i) => !!taps[i]);
  for (const c of chips) for (const i of chipBlocks(days, c)) free[i] = true;
  return free;
}

// ---------- draft on the answering device ----------

export interface AnswerDraft {
  /** the link it belongs to, as its sender made it (linkKey) */
  link: string;
  /** the days that link asks about and who sent it (draftKey): the times fit its other versions too (WCW-251) */
  about: string;
  name: string;
  chips: AnswerChip[];
  /** exact taps from the grid (on top of the chips) */
  taps: boolean[];
  /** the link's ideas that were ticked, in their words: another link has another idea in the same place (WCW-251) */
  votes: string[];
  added: string[];
  at: number;
}

export const MAX_DRAFTS = 5;
export const DRAFT_TTL_MS = 15 * 24 * 60 * 60 * 1000;

/** What every version of a link has in common: the first day + span + first person, read from the decoded link. */
export function draftKey(t: { week: string; span?: string; people: { name: string }[] }): string {
  return [t.week, t.span ?? "week", (t.people[0]?.name ?? "").toLowerCase()].join("|");
}

const isChip = (c: unknown): c is AnswerChip => ANSWER_CHIPS.includes(c as AnswerChip);
const bools = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).map((x) => x === true) : []);
const words = (v: unknown) => (Array.isArray(v) ? v.filter((a): a is string => typeof a === "string").slice(0, 6) : []);

/** Reads stored drafts, dropping anything malformed or older than DRAFT_TTL_MS. */
export function readDrafts(raw: string | null, now: number): AnswerDraft[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: AnswerDraft[] = [];
  for (const x of data) {
    if (!x || typeof x !== "object") continue;
    const d = x as Record<string, unknown>;
    if (typeof d.link !== "string" || typeof d.at !== "number" || now - d.at > DRAFT_TTL_MS) continue;
    out.push({
      link: d.link,
      // Stored by the version before WCW-251: its `link` is the day and the name, its votes had no words.
      about: typeof d.about === "string" ? d.about : d.link,
      name: typeof d.name === "string" ? d.name.slice(0, 24) : "",
      chips: Array.isArray(d.chips) ? d.chips.filter(isChip) : [],
      taps: bools(d.taps, 56),
      votes: words(d.votes),
      added: words(d.added),
      at: d.at,
    });
    if (out.length === MAX_DRAFTS) break;
  }
  return out;
}

/** True when a draft holds anything worth restoring. */
export const hasProgress = (d: Pick<AnswerDraft, "chips" | "taps" | "votes" | "added">) =>
  d.chips.length > 0 || d.taps.some(Boolean) || d.votes.length > 0 || d.added.length > 0;

/**
 * What was picked for this very link. Without that, for another one from the same person about the same days: the link
 * corrected, or a second one. The times are the same times then, and so is a vote for the very same idea; the
 * rest stays with the link it was picked for (WCW-251).
 */
export function draftFor(list: AnswerDraft[], link: string, about: string | undefined, ideas: string[]): AnswerDraft | null {
  const own = list.find((d) => d.link === link);
  if (own) return own;
  const near = list.find((d) => d.about === about);
  const fits = near && { ...near, votes: near.votes.filter((v) => ideas.includes(v)), added: [] };
  return fits && hasProgress(fits) ? fits : null;
}

/** Puts a draft first (replacing the same link's, and one the version before kept), keeps the newest MAX_DRAFTS. Empty drafts are dropped. */
export function putDraft(list: AnswerDraft[], d: AnswerDraft): AnswerDraft[] {
  const rest = list.filter((x) => x.link !== d.link && x.link !== d.about);
  return (hasProgress(d) ? [d, ...rest] : rest).slice(0, MAX_DRAFTS);
}

export const dropDraft = (list: AnswerDraft[], link: string) => list.filter((x) => x.link !== link);

/** Under this, an answer counts as a 10-second answer (roadmap A1 "Done when"). */
export const FAST_ANSWER_MS = 10_000;
