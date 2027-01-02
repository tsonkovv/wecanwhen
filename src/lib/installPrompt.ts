/**
 * Home Screen install (WCW-048): what this device can do and the browser's own
 * install prompt. Chrome and Edge fire `beforeinstallprompt` once, early, so it
 * is caught by a line in the page head (BIP_BOOT in lib/installBoot.ts), before any script
 * has loaded, and kept here for every Install button (Today, /t, You → Install, the tour).
 * Listen here only: a second listener on a page misses a prompt that came earlier (WCW-209).
 * iOS has no prompt: the tour shows Safari's steps instead. No fake prompts.
 */
import type { InstallPlatform } from "./domain/guide";
import { platformOf } from "./domain/install";
import { browserHere, getInstallState, markInstalled } from "./installAha";
import { countFunnelStep } from "./togetherCount";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

type BIPWindow = Window & { __wcwBip?: BIPEvent | null };

let deferred: BIPEvent | null = null;

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
const drop = () => {
  deferred = null;
  (window as BIPWindow).__wcwBip = null;
};

if (typeof window !== "undefined") {
  // The prompt may have come before this script did (a cached page, or the website before /app).
  deferred = (window as BIPWindow).__wcwBip ?? null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    drop();
    // WCW-205: counted once per device (install rate after the aha).
    if (!getInstallState().installed) countFunnelStep("app_installed");
    markInstalled();
    changed();
  });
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
  return platformOf(browserHere());
}

/** The browser offered its own install prompt on this visit. */
export const canPromptInstall = () => deferred !== null;

/** Shows the browser's install prompt. Resolves true when the person installed. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  drop(); // a prompt can be shown only once
  changed();
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}
