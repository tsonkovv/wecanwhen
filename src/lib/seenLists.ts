/**
 * Where "while you were away" keeps what this device last saw of each list
 * (WCW-078): per space and list, id → [done, title]. On this device only, never
 * synced or sent; cleared with the device's data (actions.resetAll, sign-out
 * wipe). Your own edits update it at once (src/lib/replay.ts), so only what
 * arrived from someone else (or another of your devices) replays.
 */
import { snapshot, type ReplayItem, type Seen } from "./domain/replay";

const KEY = "wcw-seen-lists-v1";
export type ListName = "shopping" | "tasks";
type All = Record<string, Seen>;

export function readAll(): All {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
export function writeAll(all: All) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* replay is optional */ }
}

export const listKey = (spaceId: string, list: ListName) => `${spaceId}:${list}`;
export function getSeen(key: string): Seen | undefined { return typeof window === "undefined" ? undefined : readAll()[key]; }
export function setSeen(key: string, items: ReadonlyArray<ReplayItem>) {
  if (typeof window === "undefined") return;
  writeAll({ ...readAll(), [key]: snapshot(items) });
}
export function forgetSeen(spaceId?: string) {
  try {
    if (!spaceId) return localStorage.removeItem(KEY);
    const all = readAll();
    for (const k of Object.keys(all)) if (k.startsWith(`${spaceId}:`)) delete all[k];
    writeAll(all);
  } catch { /* nothing kept */ }
}
