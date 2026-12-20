/**
 * Home Screen install (WCW-048): what this device can do and the browser's own
 * install prompt. Chrome and Edge fire `beforeinstallprompt` once, early, so it
 * is caught as soon as this module loads and kept for the tour's install step.
 * iOS has no prompt: the tour shows Safari's steps instead. No fake prompts.
 */
import type { InstallPlatform } from "./domain/guide";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: BIPEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => { deferred = null; changed(); });
}

/** Called when the browser's install prompt arrives or is used up. Returns the unsubscribe. */
export function onInstallPromptChange(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** Opened from the Home Screen (or as an installed desktop app). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function installPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|Safari\//.test(ua) ? "ios" : "ios-inapp";
  return /Android/.test(ua) ? "android" : "desktop";
}

/** The browser offered its own install prompt on this visit. */
export const canPromptInstall = () => deferred !== null;

/** Shows the browser's install prompt. Resolves true when the person installed. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // a prompt can be shown only once
  changed();
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}
