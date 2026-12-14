/**
 * Which spaces have Pro right now, as the server reported it (WCW-010).
 * Kept in memory only, never stored: the server decides and re-checks every
 * add, so a stale or tampered value can at most show the wrong hint. Filled by
 * the signed-in account (src/lib/cloud/billingSession.ts); empty without one.
 */
import { useSyncExternalStore } from "react";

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
