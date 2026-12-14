import { parseGuideState, type GuideState } from "./domain/guide";

/**
 * Device-local record of which guides this screen has shown (WCW-034). Kept
 * outside the app data (no schema change, not in backups or sync): it describes
 * this browser, not the person's plans.
 */
export const GUIDE_KEY = "wcw-guide";
const EVENT = "wcw:guide";

export function loadGuideState(): GuideState | null {
  try {
    return parseGuideState(localStorage.getItem(GUIDE_KEY));
  } catch {
    return null;
  }
}

export function saveGuideState(state: GuideState) {
  try {
    localStorage.setItem(GUIDE_KEY, JSON.stringify(state));
  } catch {}
}

/** Replays a guide from anywhere (You → Take the tour / What's new). */
export function requestGuide(kind: "tour" | "whatsNew") {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }));
}

export function onGuideRequest(fn: (kind: "tour" | "whatsNew") => void) {
  const h = (e: Event) => {
    const k = (e as CustomEvent).detail;
    if (k === "tour" || k === "whatsNew") fn(k);
  };
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
