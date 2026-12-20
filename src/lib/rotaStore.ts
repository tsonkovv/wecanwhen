"use client";
/** Device store for the rota that repeats by itself (roadmap A2). The painted days sync; the rota itself stays on this phone. */
import { useSyncExternalStore } from "react";
import { parseRota, type SavedRota } from "./rota";

const KEY = "wcw-rota";
const listeners = new Set<() => void>();
let cache: { raw: string | null; rota: SavedRota | null } = { raw: null, rota: null };

export function getRota(): SavedRota | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, rota: raw ? parseRota(JSON.parse(raw)) : null };
  } catch {
    return null;
  }
  return cache.rota;
}
export function setRota(rota: SavedRota | null): void {
  try {
    if (rota) localStorage.setItem(KEY, JSON.stringify(rota));
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const useRota = () => useSyncExternalStore(subscribe, getRota, () => null);
