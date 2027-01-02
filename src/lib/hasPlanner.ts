import { useSyncExternalStore } from "react";

/** Where this device keeps the planner (src/lib/store.ts). */
export const DATA_KEY = "wcw-data-v1";

/** Whether somebody has set up a planner on this device. Reads that one fact and nothing else. */
export function plannerHere(raw: string | null): boolean {
  if (!raw) return false;
  try {
    return (JSON.parse(raw) as { profile?: { onboarded?: unknown } } | null)?.profile?.onboarded === true;
  } catch {
    return false;
  }
}

let seen: { raw: string | null; here: boolean } | null = null;
const read = () => {
  let raw: string | null = null;
  try { raw = localStorage.getItem(DATA_KEY); } catch {}
  if (!seen || seen.raw !== raw) seen = { raw, here: plannerHere(raw) };
  return seen.here;
};
const onOtherWindow = (cb: () => void) => { window.addEventListener("storage", cb); return () => window.removeEventListener("storage", cb); };

/**
 * For the website's "Open app" or "Sign up" buttons. It asked the planner's whole store, which every first
 * visitor then downloaded (34 KB) for two words on a button (WCW-252).
 */
export const usePlannerHere = (): boolean => useSyncExternalStore(onOtherWindow, read, () => false);
