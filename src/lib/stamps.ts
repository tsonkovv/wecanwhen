"use client";
import { useSyncExternalStore } from "react";
import { cleanStamps, MAX_STAMPS, STARTER_STAMPS, stampFor, type Stamp } from "./paint";
import { activeLang, tr, trc } from "./i18n";
import { fmtTimeRange } from "./dates";
import type { AvailabilityEntry } from "./store";
import { withUse, type Uses } from "./dayButtons";

/** A shift in the app's language. "Off" is a day off here; without the context it is a switch that is off (WCW-258). */
export function shiftWord(id: string): string | undefined {
  const word: Record<string, string> = { early: trc("shift", "Early"), late: trc("shift", "Late"), night: trc("shift", "Night"), off: trc("shift", "Off") };
  return word[id];
}

/** The starter buttons in the app's language (WCW-099); once saved, a button keeps its name. */
function starters(): Stamp[] {
  return STARTER_STAMPS.map((s) => ({ ...s, name: shiftWord(s.id) ?? s.name }));
}

/**
 * The person's shift buttons (WCW-056), kept on this device like Settings. They hold
 * only a name, two times and a colour; what gets shared is the free/busy they paint.
 */
export const STAMPS_KEY = "wcw-stamps";
const EVT = "wcw-stamps-change";

let cache: { raw: string | null; lang: string; list: Stamp[] } | null = null;

export function getStamps(): Stamp[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STAMPS_KEY); } catch { /* blocked storage: starters */ }
  if (cache && cache.raw === raw && cache.lang === activeLang()) return cache.list;
  let list: Stamp[] | null = null;
  try { list = raw ? cleanStamps(JSON.parse(raw)) : null; } catch { list = null; }
  cache = { raw, lang: activeLang(), list: list ?? starters() };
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

/** "Late instead of Early": what is said when a shift took another one's place without lying on it (WCW-252). */
export function swapWords(name: string, beside: AvailabilityEntry[]): string {
  const old = new Set(beside.map((a) => stampFor(a, getStamps())?.name ?? a.label ?? fmtTimeRange(a.start, a.end, true)));
  return tr("{new} instead of {old}", { new: name, old: [...old].join(", ") });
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

/** How often and when each button was last used (WCW-069 step 11), so Today offers yours first. Device only, like the buttons. */
export const STAMP_USES_KEY = "wcw-stamp-uses-v1";
let usesCache: { raw: string | null; v: Uses } | null = null;
export function getStampUses(): Uses {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STAMP_USES_KEY); } catch { /* blocked storage */ }
  if (usesCache?.raw === raw) return usesCache.v;
  let v: Uses = {};
  try { const p = raw ? JSON.parse(raw) : {}; if (p && typeof p === "object" && !Array.isArray(p)) v = p; } catch { v = {}; }
  usesCache = { raw, v };
  return v;
}
export function recordStampUse(id: string) {
  try { localStorage.setItem(STAMP_USES_KEY, JSON.stringify(withUse(getStampUses(), id, Date.now()))); } catch { /* optional */ }
  window.dispatchEvent(new Event(EVT));
}
const EMPTY: Uses = {};
export function useStampUses(): Uses {
  return useSyncExternalStore(subscribe, getStampUses, () => EMPTY);
}

/** A Today idea the person taps becomes one of their buttons, so Paint has it too (while there's room). */
export function adoptStamp(s: Stamp): Stamp {
  const list = getStamps();
  const have = list.find((x) => x.id === s.id || (x.status === s.status && x.from === s.from && x.to === s.to));
  if (have) return have;
  if (list.length < MAX_STAMPS) setStamps([...list, s]);
  return s;
}
