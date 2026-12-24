/**
 * "While you were away" (WCW-078, founder idea 2026-12-15): when a list opens,
 * replay what changed since this device last saw it, so the eye lands on what
 * someone else did instead of scanning a cold list. Pure: the caller keeps the
 * snapshot (src/lib/replay.ts) and renders the steps.
 */

/** What this device last knew of one list: id → [done 0/1, title, 1 when it was off the list]. */
export type Seen = Record<string, [0 | 1, string, 1?]>;
/** `quiet`: known, but kept off the list for now (a long-term reminder that rests, WCW-224), so never news. */
export type ReplayItem = { id: string; done: boolean; title: string; quiet?: boolean };
export type ChangeKind = "added" | "done" | "undone" | "removed";
export type Change = { id: string; kind: ChangeKind; title: string };

/** At most this many changes play one by one; the rest land together at the end. */
export const MAX_STEPS = 6;
/** A snapshot never keeps more than this many rows per list. */
export const MAX_SEEN = 300;

export function snapshot(items: ReadonlyArray<ReplayItem>): Seen {
  const out: Seen = {};
  for (const x of items.slice(0, MAX_SEEN)) out[x.id] = seenAs(x);
  return out;
}
export const seenAs = (x: ReplayItem): Seen[string] => (x.quiet ? [x.done ? 1 : 0, x.title, 1] : [x.done ? 1 : 0, x.title]);

/**
 * Changes from `seen` to `items`, in a calm order: things done first (the news),
 * then new things, then things un-ticked, then removed. No snapshot yet means
 * nothing to replay: the first visit is the baseline.
 */
export function diffSeen(seen: Seen | undefined, items: ReadonlyArray<ReplayItem>): Change[] {
  if (!seen) return [];
  const now = new Set<string>();
  const done: Change[] = [], added: Change[] = [], undone: Change[] = [], removed: Change[] = [];
  for (const x of items) {
    now.add(x.id);
    const was = seen[x.id];
    if (x.quiet || was?.[2]) continue; // it rests, or its day came: nobody did anything
    if (!was) added.push({ id: x.id, kind: "added", title: x.title });
    else if (!was[0] && x.done) done.push({ id: x.id, kind: "done", title: x.title });
    else if (was[0] && !x.done) undone.push({ id: x.id, kind: "undone", title: x.title });
  }
  for (const [id, [, title, quiet]] of Object.entries(seen)) if (!now.has(id) && !quiet) removed.push({ id, kind: "removed", title });
  return [...done, ...added, ...undone, ...removed];
}

/**
 * What a row looks like before step `step` has played (steps < `step` have played).
 * `undefined` = not shown yet (an added row before its turn).
 */
export function shownBefore(changes: ReadonlyArray<Change>, step: number, seen: Seen | undefined, item: ReplayItem): ReplayItem | undefined {
  const i = changes.findIndex((c) => c.id === item.id);
  if (i < 0 || i < step) return item;
  const c = changes[i];
  if (c.kind === "added") return undefined;
  const was = seen?.[item.id];
  return was ? { ...item, done: was[0] === 1 } : item;
}

/** Rows removed elsewhere that still show until their turn. */
export function ghosts(changes: ReadonlyArray<Change>, step: number, seen: Seen | undefined): ReplayItem[] {
  return changes
    .map((c, i) => ({ c, i }))
    .filter(({ c, i }) => c.kind === "removed" && i >= step)
    .map(({ c }) => ({ id: c.id, done: seen?.[c.id]?.[0] === 1, title: c.title }));
}

/** A verb, or a counted phrase ("{n} bought" in the app's language) for screens that translate it. */
export type ReplayVerb = string | ((n: number) => string);

/** "Jamie bought 3 · added 1" when one other person shares the list, else "3 bought · 1 added". */
export function summary(changes: ReadonlyArray<Change>, verbs: { done: ReplayVerb; added: ReplayVerb; undone: ReplayVerb; removed: ReplayVerb }, who?: string): string {
  const n = (k: ChangeKind) => changes.filter((c) => c.kind === k).length;
  const say = (k: ChangeKind & keyof typeof verbs) => { const v = verbs[k]; return typeof v === "function" ? v(n(k)) : who ? `${v} ${n(k)}` : `${n(k)} ${v}`; };
  const parts = (["done", "added", "undone", "removed"] as const).filter((k) => n(k) > 0).map(say);
  if (!parts.length) return "";
  return who ? `${who} ${parts.join(", ")}` : parts.join(" · ");
}
