"use client";
/**
 * Days-to-together on the app icon (WCW-207). Rules in ./domain/install.ts (ICON_BADGE,
 * badgeDays). Only in the installed app, only where the browser has the Badging API, and
 * not when switched off on this device (Notifications → This phone). Failures are ignored:
 * iPhone refuses a badge until alerts are allowed.
 */
import { useSyncExternalStore } from "react";
import { badgeDays, ICON_BADGE } from "./domain/install";
import { nextTogether } from "./countdown";
import { isStandalone } from "./installPrompt";
import type { State } from "./store";

const KEY = "wcw-badge";
type Nav = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
const listeners = new Set<() => void>();

export const badgeSupported = () => typeof navigator !== "undefined" && typeof (navigator as Nav).setAppBadge === "function";

export function badgeOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setBadgeOn(on: boolean, s: State | null): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {}
  listeners.forEach((f) => f());
  updateBadge(s);
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
export const useBadgeOn = () => useSyncExternalStore(subscribe, badgeOn, () => true);

/** Puts the number on the icon, or clears it. */
export function updateBadge(s: State | null, now = Date.now()): void {
  if (!badgeSupported() || !isStandalone()) return;
  const nav = navigator as Nav;
  const n = ICON_BADGE && badgeOn() && s ? badgeDays(nextTogether(s, now)?.start ?? null, now) : 0;
  const p = n > 0 ? nav.setAppBadge!(n) : nav.clearAppBadge?.();
  p?.catch(() => {});
}
