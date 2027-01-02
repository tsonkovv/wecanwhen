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

/** `plans`: what people said about a shared plan once it had passed (WCW-261, ./planAnswers.ts). Never in a list's history. */
export type ActivityList = "shopping" | "tasks" | "plans";
export const LISTS: readonly ActivityList[] = ["shopping", "tasks", "plans"];
/** What people said about a plan; `reopened` takes the answer before it back. */
export type PlanAction = "kept" | "moved" | "missed" | "reopened";
/** bought/unbought: groceries; done/undone: to-dos and chores (a chore's turn done counts as done). */
export type ActivityAction = "added" | "bought" | "unbought" | "done" | "undone" | "edited" | "removed" | "cleared" | PlanAction;
export const ACTIONS: readonly ActivityAction[] = ["added", "bought", "unbought", "done", "undone", "edited", "removed", "cleared", "kept", "moved", "missed", "reopened"];

export interface Activity {
  id: string;
  spaceId: string;
  list: ActivityList;
  /** The item it was about. It may be gone (removed, cleared). */
  itemId: string;
  /** The item's name at the time, so the history still reads after it is gone. */
  title: string;
  action: ActivityAction;
  /** For a change of name: what it was called before ("Milk" in "changed Milk to Oat milk"). For a plan: when it was, as an ISO time. */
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
/** ...and at most this many entries per list in a space. Ticks are not counted against it: the week's points come from them (./score.ts). */
export const KEEP_PER_LIST = 60;
/** What people said about their plans stays longer than a list's history: the weeks in a row are read from it. */
export const PLAN_KEEP_DAYS = 420;
/** A tick and its un-tick by the same person this close together cancel out: a slip, not news. */
export const SLIP_MS = 60_000;
/** Same person, same verb, this close together: one line in the history ("added Bread, Milk"). */
export const GROUP_MS = 5 * 60_000;

/** A tick or its un-tick, and what undoes it. */
const OPPOSITE: Partial<Record<ActivityAction, ActivityAction>> = { bought: "unbought", unbought: "bought", done: "undone", undone: "done" };

/** Drops entries past the window or past the cap, newest kept. Returns the same array when nothing changes. */
export function trimActivity(list: Activity[], now: number): Activity[] {
  const since = (days: number) => now - days * 86_400_000;
  const counts = new Map<string, number>();
  const keep = new Set<string>();
  for (const a of [...list].sort((x, y) => y.at - x.at)) {
    if (a.at < since(a.list === "plans" ? PLAN_KEEP_DAYS : KEEP_DAYS)) continue;
    if (a.list !== "plans" && !OPPOSITE[a.action]) {
      const k = `${a.spaceId}|${a.list}`;
      const n = counts.get(k) ?? 0;
      if (n >= KEEP_PER_LIST) continue;
      counts.set(k, n + 1);
    }
    keep.add(a.id);
  }
  return keep.size === list.length ? list : list.filter((a) => keep.has(a.id));
}

/**
 * Adds one entry. Nothing is ever taken out for it: a tick may have gone up to the others already, and taken out here
 * it stayed there (WCW-261). A slip is left out when the history is read instead (see withoutSlips).
 */
export const logActivity = (list: Activity[], entry: Activity): Activity[] => [...list, entry];

const takesBack = (a: Activity) => (a.action === "unbought" || a.action === "undone" ? 1 : 0);
/** Oldest first, the same on every phone. In one and the same millisecond a tick comes before the un-tick that takes it back. */
export const inOrder = (a: Activity, b: Activity): number => a.at - b.at || takesBack(a) - takesBack(b) || (a.id < b.id ? -1 : 1);

/** Without the ticks the same person took back within SLIP_MS: tapping twice leaves no trace. `list` oldest first. */
function withoutSlips(list: Activity[]): Activity[] {
  const last = new Map<string, Activity[]>(), gone = new Set<Activity>();
  for (const a of list) {
    if (!OPPOSITE[a.action]) continue;
    const before = last.get(a.itemId) ?? [], b = before[before.length - 1];
    if (b && b.action === OPPOSITE[a.action] && b.by === a.by && a.at - b.at < SLIP_MS) { gone.add(b).add(a); before.pop(); } else before.push(a);
    last.set(a.itemId, before);
  }
  return gone.size ? list.filter((a) => !gone.has(a)) : list;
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
  const mine = withoutSlips(list.filter((a) => a.spaceId === spaceId && a.list === which).sort(inOrder)).reverse();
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
