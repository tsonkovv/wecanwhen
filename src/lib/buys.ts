"use client";
/**
 * Where grocery suggestions (WCW-069) are kept: on this device only, per space, the
 * titles added to a shopping list with how often and when. Never synced, never sent.
 * Cleared with the device's data (actions.resetAll) and with the space.
 */
import { useSyncExternalStore } from "react";
import { remember, suggest, type BuyHistory } from "./domain/buys";

const KEY = "wcw-buys-v1";
const tell = () => { try { window.dispatchEvent(new Event(EVT)); } catch { /* no window events (tests) */ } };
const EVT = "wcw-buys";
type All = Record<string, BuyHistory>;

let cacheRaw: string | null | undefined;
let cache: All = {};
function read(): All {
  if (typeof window === "undefined") return {};
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* blocked storage: no suggestions */ }
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      const v = raw ? JSON.parse(raw) : {};
      cache = v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch { cache = {}; }
  }
  return cache;
}
function write(all: All) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* suggestions are optional */ }
  tell();
}

export function recordBuys(spaceId: string, titles: string[]) {
  if (typeof window === "undefined" || !titles.length) return;
  const all = read();
  write({ ...all, [spaceId]: remember(all[spaceId] ?? {}, titles, Date.now()) });
}
export function forgetBuys(spaceId?: string) {
  if (typeof window === "undefined") return;
  if (!spaceId) {
    try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
    tell();
    return;
  }
  const { [spaceId]: _gone, ...rest } = read();
  void _gone;
  write(rest);
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
};

/** Things this space often adds that aren't on the list now. */
export function useBuySuggestions(spaceId: string, onList: string[], max = 8): string[] {
  const h = useSyncExternalStore(subscribe, () => read()[spaceId], () => undefined);
  // The clock only decides when one-offs fade: the day the page opened is close enough.
  return h ? suggest(h, onList, openedAt, max) : [];
}
const openedAt = typeof window === "undefined" ? 0 : Date.now();

/** Everything this space has had on its list, as it was written: how Drop it in knows "tahini" is something to buy (WCW-259). */
export const boughtBefore = (spaceId: string): string[] => Object.values(read()[spaceId] ?? {}).map((x) => x.title);
