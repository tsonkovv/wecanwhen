/**
 * Which spaces have Pro right now, as the server reported it (WCW-010).
 * Kept in memory only, never stored: the server decides and re-checks every
 * add, so a stale or tampered value can at most show the wrong hint. Filled by
 * the signed-in account (src/lib/cloud/billingSession.ts); empty without one.
 */
import { useSyncExternalStore } from "react";
import type { ProLine } from "./proStatusLine";

let pro: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

export function setProSpaces(ids: Iterable<string>) {
  const next = new Set(ids);
  if (next.size === pro.size && [...next].every((id) => pro.has(id))) return;
  pro = next;
  listeners.forEach((l) => l());
}

export function isProSpace(id: string): boolean {
  return pro.has(id);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const EMPTY: ReadonlySet<string> = new Set();

export function useProSpaces(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => pro, () => EMPTY);
}

/**
 * The Pro status line of each space (WCW-163), as the server reported it. Same
 * rules as above: memory only, display only, empty without an account.
 */
let lines: ReadonlyMap<string, ProLine> = new Map();
const lineListeners = new Set<() => void>();

export function setProLines(next: ReadonlyMap<string, ProLine>) {
  if (next.size === lines.size && [...next].every(([id, l]) => JSON.stringify(lines.get(id)) === JSON.stringify(l))) return;
  lines = next;
  lineListeners.forEach((l) => l());
}

function subscribeLines(cb: () => void) {
  lineListeners.add(cb);
  return () => lineListeners.delete(cb);
}

const NO_LINES: ReadonlyMap<string, ProLine> = new Map();

export function useProLine(spaceId: string): ProLine | null {
  return useSyncExternalStore(subscribeLines, () => lines, () => NO_LINES).get(spaceId) ?? null;
}

/** Every space's Pro status line (for the gift-ending note, WCW-193). */
export function useProLines(): ReadonlyMap<string, ProLine> {
  return useSyncExternalStore(subscribeLines, () => lines, () => NO_LINES);
}
