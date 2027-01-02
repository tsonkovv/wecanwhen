"use client";
import { useSyncExternalStore } from "react";
import { EMPTY_TIPS, markSeen, markTried, parseTipState, replayAll, type TipState } from "./domain/tips";

/**
 * Device-local record of tips (WCW-106), like the tour's "wcw-guide": it describes
 * this screen, not the person's plans, so it is not synced or backed up.
 *
 * For a feature: call `tipDone("your-tip-id")` at the moment the person uses the
 * hidden thing (the menu opened, the swipe fired). That is all the wiring a tip
 * needs besides its entry in tipContent.ts.
 */
export const TIPS_KEY = "wcw-tips";
const listeners = new Set<() => void>();
let cache: TipState | null = null;
let raw: string | null = null;

function read(): TipState {
  try {
    const r = localStorage.getItem(TIPS_KEY);
    if (cache && r === raw) return cache;
    raw = r;
    cache = parseTipState(r);
  } catch {
    cache ??= { ...EMPTY_TIPS };
  }
  return cache;
}

function write(next: TipState) {
  cache = next;
  try {
    raw = JSON.stringify(next);
    localStorage.setItem(TIPS_KEY, raw);
  } catch {}
  listeners.forEach((f) => f());
}

export const getTips = (): TipState => (typeof window === "undefined" ? EMPTY_TIPS : read());

/** The person just used the feature a tip is about. Safe to call every time. */
export function tipDone(id: string) {
  if (typeof window === "undefined") return;
  const s = read();
  if (!s.tried.includes(id)) write(markTried(s, id));
  window.dispatchEvent(new CustomEvent("wcw:tip-done", { detail: id }));
}

export const tipShown = (id: string) => write(markSeen(read(), id, Date.now()));
export const showTipsAgain = () => write(replayAll(read()));
export const setTipsOff = (off: boolean) => write({ ...read(), off });

export function onTipDone(fn: (id: string) => void) {
  const h = (e: Event) => fn(String((e as CustomEvent).detail));
  window.addEventListener("wcw:tip-done", h);
  return () => window.removeEventListener("wcw:tip-done", h);
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  const storage = (e: StorageEvent) => { if (e.key === TIPS_KEY) f(); };
  window.addEventListener("storage", storage);
  return () => { listeners.delete(f); window.removeEventListener("storage", storage); };
};

export function useTips(): TipState {
  return useSyncExternalStore(subscribe, getTips, () => EMPTY_TIPS);
}

/** A touch screen: tips say "press and hold" there, "right-click" with a mouse. */
export const touchScreen = () => typeof window !== "undefined" && matchMedia("(pointer: coarse)").matches;
