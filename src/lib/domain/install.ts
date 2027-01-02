/**
 * Home Screen install after the aha (WCW-205, Muse queue item 14).
 *
 * 1. Which browser this is, so the steps shown are the ones this browser has:
 *    Safari's Share steps only in Safari, Chrome's in Chrome, and so on.
 * 2. When to offer it: only after the person has seen value, i.e. an overlap on screen
 *    (Free Together result, Today's "next time you're all free") or a plan made from an
 *    overlap or marked as kept. Never on first open, never during setup, never in the tour.
 *    "Not now" waits 14 days; after the second "Not now" it never comes back on its own
 *    (the Install page in You stays).
 * 3. Week-4 return split (installed vs browser), counted once per device.
 *
 * INSTALL_AFTER_AHA = false (and a release) puts the install card back in the first-run
 * tour as shipped in WCW-131 and drops the Today card.
 * No framework imports.
 */
import type { InstallPlatform } from "./guide";

export const INSTALL_AFTER_AHA: boolean = true;

/** Counter steps that mean "this person just got value". */
export const AHA_STEPS = ["overlap_shown", "plan_from_overlap", "plan_kept", "result_planned", "kept"] as const;
export type AhaStep = (typeof AHA_STEPS)[number];
export const isAhaStep = (s: string): s is AhaStep => (AHA_STEPS as readonly string[]).includes(s);

export type InstallBrowser =
  | "ios-safari" | "ios-chrome" | "ios-edge" | "ios-firefox" | "ios-inapp"
  | "android-chrome" | "android-samsung" | "android-firefox" | "android-edge" | "android-inapp" | "android-other"
  | "mac-safari" | "desktop-chromium" | "desktop-other";

const IN_APP = /FBAN\/|FBAV\/|FB_IAB\/|\bInstagram\b|\bBarcelona\b|musical_ly|BytedanceWebview|\btrill_|\bTikTok\b|\bSnapchat\/|\bLinkedInApp\b|\bPinterest\/|MicroMessenger\/|\bLine\/|MessengerLite|; wv\)|GSA\//i;

/** The browser in hand, from the user agent and whether the screen is touch (iPadOS says "Macintosh"). */
export function installBrowser(ua: string, maxTouchPoints = 0): InstallBrowser {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (ios) {
    if (IN_APP.test(ua)) return "ios-inapp";
    if (/CriOS\//.test(ua)) return "ios-chrome";
    if (/EdgiOS\//.test(ua)) return "ios-edge";
    if (/FxiOS\//.test(ua)) return "ios-firefox";
    // Safari puts "Safari/" in its user agent; web views inside other apps leave it out.
    return /Safari\//.test(ua) ? "ios-safari" : "ios-inapp";
  }
  if (/Android/.test(ua)) {
    if (IN_APP.test(ua)) return "android-inapp";
    if (/SamsungBrowser\//.test(ua)) return "android-samsung";
    if (/Firefox\//.test(ua)) return "android-firefox";
    if (/EdgA\//.test(ua)) return "android-edge";
    if (/Chrome\//.test(ua) && !/OPR\/|YaBrowser\/|UCBrowser\//.test(ua)) return "android-chrome";
    return "android-other";
  }
  if (/Edg\/|Chrome\//.test(ua) && !/Firefox\//.test(ua)) return "desktop-chromium";
  if (/Macintosh/.test(ua) && /Version\/\d+.*Safari\//.test(ua)) return "mac-safari";
  return "desktop-other";
}

/** The older, coarser platform the tour and alerts use. */
export function platformOf(b: InstallBrowser): InstallPlatform {
  if (b === "ios-inapp") return "ios-inapp";
  if (b.startsWith("ios-")) return "ios";
  if (b.startsWith("android-")) return "android";
  return "desktop";
}

/** Browsers with an install path at all (with or without the browser's own prompt). */
export function canInstallHere(b: InstallBrowser, canPrompt: boolean): boolean {
  return canPrompt || (b !== "desktop-other" && b !== "desktop-chromium");
}

/** Device-only record (localStorage wcw-install). Days are local ISO dates. */
export interface InstallAhaState {
  /** First day value was seen on this device. */
  aha?: string;
  /** How many times "Not now" was tapped. */
  notNow: number;
  /** Not offered again before this day. */
  until?: string;
  /** Installed (the browser said so, or the app was opened from the Home Screen). */
  installed?: boolean;
  /** First day this device opened the app (for the week-4 return count). */
  first?: string;
  /** The week-4 return was counted. */
  w4?: boolean;
}

export const EMPTY_INSTALL: InstallAhaState = { notNow: 0 };
export const SNOOZE_DAYS = 14;
export const MAX_NOT_NOW = 2;

export function parseInstallState(raw: string | null): InstallAhaState {
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (!o || typeof o !== "object") return EMPTY_INSTALL;
    const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
    return {
      aha: day(o.aha),
      notNow: Number.isInteger(o.notNow) && o.notNow > 0 ? Math.min(o.notNow, MAX_NOT_NOW) : 0,
      until: day(o.until),
      installed: o.installed === true || undefined,
      first: day(o.first),
      w4: o.w4 === true || undefined,
    };
  } catch {
    return EMPTY_INSTALL;
  }
}

const dayNum = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;
const isoOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => dayNum(b) - dayNum(a);
export const plusDays = (iso: string, n: number) => isoOf(dayNum(iso) + n);

export const withAha = (s: InstallAhaState, today: string): InstallAhaState => (s.aha ? s : { ...s, aha: today });

export const withNotNow = (s: InstallAhaState, today: string): InstallAhaState => ({ ...s, notNow: Math.min(s.notNow + 1, MAX_NOT_NOW), until: plusDays(today, SNOOZE_DAYS) });

/** Should Today offer the Home Screen now? */
export function shouldOfferInstall(s: InstallAhaState, o: { today: string; standalone: boolean; browser: InstallBrowser; canPrompt: boolean; /** a shared space is on this phone only, without an account */ onlyHere?: boolean }): boolean {
  if (!INSTALL_AFTER_AHA || o.standalone || s.installed || !s.aha) return false;
  if (s.notNow >= MAX_NOT_NOW || (s.until && o.today < s.until)) return false;
  // A Home Screen app on an iPhone starts empty, apart from the browser: without an account the space wouldn't be in it (WCW-252).
  if (o.onlyHere && platformOf(o.browser) === "ios") return false;
  return canInstallHere(o.browser, o.canPrompt);
}

/**
 * Week-4 return (Muse metric "installed W4 vs non-installed"): a device that opens the app
 * 21 to 34 days after its first open counts once, as installed or browser. The counter
 * keeps only the two numbers.
 */
export function week4Return(s: InstallAhaState, today: string, standalone: boolean): { next: InstallAhaState; step: "w4_back_installed" | "w4_back_browser" | null } {
  if (!s.first) return { next: { ...s, first: today }, step: null };
  if (s.w4) return { next: s, step: null };
  const d = daysBetween(s.first, today);
  if (d < 21) return { next: s, step: null };
  if (d > 34) return { next: { ...s, w4: true }, step: null };
  return { next: { ...s, w4: true }, step: standalone || s.installed ? "w4_back_installed" : "w4_back_browser" };
}

/**
 * Days-to-together on the app icon (WCW-207, Plamen's yes 2026-12-21: "try the icon badge").
 * The Home Screen app's icon shows how many days until the next time together (Today's
 * countdown): 1 = tomorrow. Nothing on the day itself (Today says it) or when there is none.
 * Badging API: iPhone Home Screen apps (iOS 16.4+, alerts allowed), installed Chrome/Edge on
 * computers; Android shows a dot. Set false + release to switch it off for everyone.
 */
export const ICON_BADGE: boolean = true;

/** Whole calendar days from `now` to `start`, local clock. 0 = today (no badge). */
export function badgeDays(start: number | null, now: number): number {
  if (start == null) return 0;
  const a = new Date(now), b = new Date(start);
  const d = Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
  return d > 0 && d <= 99 ? d : 0;
}
