/**
 * Who did what on a shared list (WCW-103, Plamen 2026-12-15: "when groceries are
 * added, marked, bought, edited, be visible who from the group did it", plus a
 * short history). Pure, no framework imports; unit-tested in activity.test.ts.
 *
 * Two pieces:
 *  - each item carries who added it, who ticked it and who last changed it
 *    (fields on the item, stamped again by the database so nobody can forge them);
 *  - a short, capped log of what happened on the list (`Activity`), so removed
 *    and cleared things show up too. Built for groceries first; `list` leaves room
 *    for to-dos and chores later.
 */

export type ActivityList = "shopping" | "tasks";
export const LISTS: readonly ActivityList[] = ["shopping", "tasks"];
/** bought/unbought: groceries; done/undone: to-dos and chores (a chore's turn done counts as done). */
export type ActivityAction = "added" | "bought" | "unbought" | "done" | "undone" | "edited" | "removed" | "cleared";
export const ACTIONS: readonly ActivityAction[] = ["added", "bought", "unbought", "done", "undone", "edited", "removed", "cleared"];

export interface Activity {
  id: string;
  spaceId: string;
  list: ActivityList;
  /** The item it was about. It may be gone (removed, cleared). */
  itemId: string;
  /** The item's name at the time, so the history still reads after it is gone. */
  title: string;
  action: ActivityAction;
  /** For a change of name: what it was called before ("Milk" in "changed Milk to Oat milk"). */
  was?: string;
  /** Member id ("me" for this account, like everywhere else on the device). */
  by: string;
  at: number;
}

/** Who touched an item, on the item itself. All optional: older items have none. */
export interface Attribution {
  addedBy?: string;
  doneBy?: string;
  doneAt?: number;
  editedBy?: string;
  editedAt?: number;
}

/** The history keeps this many days... */
export const KEEP_DAYS = 14;
/** ...and at most this many entries per list in a space. */
export const KEEP_PER_LIST = 60;
/** A tick and its un-tick by the same person this close together cancel out: a slip, not news. */
export const SLIP_MS = 60_000;
/** Same person, same verb, this close together: one line in the history ("added Bread, Milk"). */
export const GROUP_MS = 5 * 60_000;

/** Drops entries past the window or past the cap, newest kept. Returns the same array when nothing changes. */
export function trimActivity(list: Activity[], now: number): Activity[] {
  const oldest = now - KEEP_DAYS * 86_400_000;
  const counts = new Map<string, number>();
  const keep = new Set<string>();
  for (const a of [...list].sort((x, y) => y.at - x.at)) {
    if (a.at < oldest) continue;
    const k = `${a.spaceId}|${a.list}`;
    const n = counts.get(k) ?? 0;
    if (n >= KEEP_PER_LIST) continue;
    counts.set(k, n + 1);
    keep.add(a.id);
  }
  return keep.size === list.length ? list : list.filter((a) => keep.has(a.id));
}

/**
 * Adds one entry. A tick undone by the same person within SLIP_MS removes the earlier
 * entry instead of adding a second one, so tapping twice leaves no trace.
 */
export function logActivity(list: Activity[], entry: Activity): Activity[] {
  const opposite: Partial<Record<ActivityAction, ActivityAction>> = { bought: "unbought", unbought: "bought", done: "undone", undone: "done" };
  const undoes = opposite[entry.action];
  if (undoes) {
    const last = latestFor(list, entry.itemId);
    if (last && last.action === undoes && last.by === entry.by && entry.at - last.at < SLIP_MS) return list.filter((a) => a.id !== last.id);
  }
  return [...list, entry];
}

/** The newest entry about an item, if any. */
export function latestFor(list: Activity[], itemId: string): Activity | undefined {
  let out: Activity | undefined;
  for (const a of list) if (a.itemId === itemId && (!out || a.at >= out.at)) out = a;
  return out;
}

/** What the item's row says about who touched it last, or null when nothing is known. */
export function lastTouch(x: Attribution & { done: boolean }): { action: "added" | "bought" | "edited"; by: string; at?: number } | null {
  if (x.done && x.doneBy) return { action: "bought", by: x.doneBy, at: x.doneAt };
  // The newest of a change and a finished turn of a chore (which stays open) wins.
  if (!x.done && x.doneBy && x.doneAt && (!x.editedAt || x.doneAt >= x.editedAt)) return { action: "bought", by: x.doneBy, at: x.doneAt };
  if (x.editedBy) return { action: "edited", by: x.editedBy, at: x.editedAt };
  if (x.addedBy) return { action: "added", by: x.addedBy };
  return null;
}

/** One line of the history: one person, one verb, one or more things. */
export interface HistoryLine { id: string; by: string; action: ActivityAction; titles: string[]; at: number; /** A rename: the name before (one item only). */ was?: string }

/**
 * The list's history, newest first, at most `limit` lines. Back-to-back entries by the
 * same person with the same verb within GROUP_MS become one line.
 */
export function historyFor(list: Activity[], spaceId: string, which: ActivityList, limit = 20): HistoryLine[] {
  const mine = list.filter((a) => a.spaceId === spaceId && a.list === which).sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : -1));
  const out: HistoryLine[] = [];
  for (const a of mine) {
    const prev = out[out.length - 1];
    // A rename stays a line of its own: "changed Milk to Oat milk" can't merge with others.
    if (prev && !prev.was && !a.was && prev.by === a.by && prev.action === a.action && prev.at - a.at <= GROUP_MS) {
      if (!prev.titles.includes(a.title)) prev.titles.push(a.title);
      continue;
    }
    if (out.length >= limit) break;
    out.push({ id: a.id, by: a.by, action: a.action, titles: [a.title], at: a.at, ...(a.was && a.was !== a.title ? { was: a.was } : {}) });
  }
  return out;
}
