"use client";
/**
 * Install after the aha (WCW-205): the device-only record behind the Today card.
 * Rules in ./domain/install.ts. Holds days and counts only, never what was planned.
 */
import { useSyncExternalStore } from "react";
import { EMPTY_INSTALL, installBrowser, parseInstallState, withAha, withNotNow, type InstallAhaState, type InstallBrowser } from "./domain/install";

const KEY = "wcw-install";
const listeners = new Set<() => void>();
let cache: { raw: string | null; s: InstallAhaState } = { raw: null, s: EMPTY_INSTALL };

const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function getInstallState(): InstallAhaState {
  if (typeof window === "undefined") return EMPTY_INSTALL;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, s: parseInstallState(raw) };
  } catch {
    return EMPTY_INSTALL;
  }
  return cache.s;
}

export function setInstallState(next: InstallAhaState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return;
  }
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

export const useInstallState = () => useSyncExternalStore(subscribe, getInstallState, () => EMPTY_INSTALL);

/** Value was just seen on this device (an overlap, a plan from it, a kept plan). */
export function markAha(): void {
  const s = getInstallState();
  if (!s.aha) setInstallState(withAha(s, localDay()));
}

export function installNotNow(): void {
  setInstallState(withNotNow(getInstallState(), localDay()));
}

export function markInstalled(): void {
  const s = getInstallState();
  if (!s.installed) setInstallState({ ...s, installed: true });
}

export const today = localDay;

export function browserHere(): InstallBrowser {
  if (typeof navigator === "undefined") return "desktop-other";
  return installBrowser(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}
