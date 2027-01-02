/**
 * "New for you" (WCW-058): when this person last looked at their to-dos, per
 * device. Nothing is sent or pushed; a to-do someone else gave you is marked
 * until you have seen your list once, then it is just a to-do.
 */
import { useSyncExternalStore } from "react";

const KEY = "wcw-tasks-seen";
const listeners = new Set<() => void>();

function read(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    if (Number.isFinite(n) && n > 0) return n;
    // First run of this release: what is already on the list isn't "new".
    const now = Date.now();
    localStorage.setItem(KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

let cached: number | null = null;
const get = () => (cached ??= read());

/** Marks everything up to now as seen. */
export function markTasksSeen(now = Date.now()) {
  cached = now;
  try { localStorage.setItem(KEY, String(now)); } catch { /* private mode: in memory only */ }
  listeners.forEach((l) => l());
}

export function useTasksSeenAt(): number {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    get,
    () => Number.MAX_SAFE_INTEGER, // server render: nothing is new
  );
}
