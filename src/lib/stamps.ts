"use client";
import { useSyncExternalStore } from "react";
import { cleanStamps, MAX_STAMPS, STARTER_STAMPS, type Stamp } from "./paint";

/**
 * The person's shift buttons (WCW-056), kept on this device like Settings. They hold
 * only a name, two times and a colour; what gets shared is the free/busy they paint.
 */
export const STAMPS_KEY = "wcw-stamps";
const EVT = "wcw-stamps-change";

let cache: { raw: string | null; list: Stamp[] } | null = null;

export function getStamps(): Stamp[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STAMPS_KEY); } catch { /* blocked storage: starters */ }
  if (cache && cache.raw === raw) return cache.list;
  let list: Stamp[] | null = null;
  try { list = raw ? cleanStamps(JSON.parse(raw)) : null; } catch { list = null; }
  cache = { raw, list: list ?? STARTER_STAMPS };
  return cache.list;
}

export function setStamps(list: Stamp[]) {
  try {
    localStorage.setItem(STAMPS_KEY, JSON.stringify(list.slice(0, MAX_STAMPS)));
  } catch { /* storage full or blocked: keeps working for this visit */ }
  window.dispatchEvent(new Event(EVT));
}

export function saveStamp(s: Stamp) {
  const list = getStamps();
  setStamps(list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s]);
}

export function deleteStamp(id: string) {
  setStamps(getStamps().filter((x) => x.id !== id));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === STAMPS_KEY || e.key === null) cb(); };
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", onStorage); };
}

export function useStamps(): Stamp[] {
  return useSyncExternalStore(subscribe, getStamps, () => STARTER_STAMPS);
}
