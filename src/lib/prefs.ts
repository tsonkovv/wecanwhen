import { useSyncExternalStore } from "react";
import { msg } from "./i18n/msg";
import { parseBudgetLayout, type BudgetLayout } from "./budgetLayout";
import { parseLayout, WIDGETS, type TodayLayout, type Widget } from "./todayLayout";
import { WORK_IDS, cleanArea, type Work } from "./aboutYou";

/**
 * Device-level personalisation (WCW-035). Kept apart from planner data: these are
 * how this person likes this phone to look and behave, not shared content, so
 * they never enter backups, sync or the on-device schema. Every choice applies
 * instantly; "auto" follows the phone (locale, OS motion setting).
 *
 * The boot script in app/layout.tsx reads the same key to set accent, text size
 * and motion before the first paint; keep the attribute names in step.
 */
export const PREFS_KEY = "wcw-prefs";
const EVT = "wcw-prefs-change";

export const ACCENTS = [
  { id: "plum", label: msg("Plum") },
  { id: "ocean", label: msg("Ocean") },
  { id: "forest", label: msg("Forest") },
  { id: "coral", label: msg("Coral") },
  { id: "rose", label: msg("Rose") },
  { id: "graphite", label: msg("Graphite") },
] as const;
export type Accent = (typeof ACCENTS)[number]["id"];

/**
 * Style (WCW-076, WCW-086): a whole palette (page, cards, sheets, glass, lines,
 * text, accent) and a quiet pattern, in light and dark. CSS: `html[data-look]`
 * in globals.css; the pattern is drawn by `.shell::before`. `canvas` (light,
 * dark) is the page colour, also used for the phone's status bar.
 */
export const LOOKS = [
  { id: "paper", label: msg("Paper"), canvas: ["#FFF7F3", "#1A1225"] },
  { id: "dusk", label: msg("Dusk"), canvas: ["#F2F0F9", "#121428"] },
  { id: "meadow", label: msg("Meadow"), canvas: ["#EFF2E9", "#101712"] },
  { id: "sky", label: msg("Sky"), canvas: ["#EBF2F9", "#0D1520"] },
  { id: "sand", label: msg("Sand"), canvas: ["#F6F0E6", "#1B1712"] },
] as const;
export type Look = (typeof LOOKS)[number]["id"];
export type TextSize = "s" | "m" | "l" | "xl";
export type Motion = "auto" | "reduced";
export type WeekStart = "auto" | "mon" | "sun" | "sat";
export type Clock = "auto" | "12" | "24";
export type StartScreen = "today" | "calendar" | "find-time" | "spaces" | "budget";
/** Optional modules. Plans and tasks are the core and are always on. */
export type Feature = "shopping" | "polls" | "expenses" | "notes";
/** A card on Today (./todayLayout.ts). */
export type TodayCard = Widget;

export interface Prefs {
  accent: Accent;
  look: Look;
  textSize: TextSize;
  motion: Motion;
  haptics: boolean;
  weekStart: WeekStart;
  clock: Clock;
  startScreen: StartScreen;
  /** Modules switched off on this device: hidden from Today, Add and space tabs. Data is kept. */
  hidden: Feature[];
  /** Today cards switched off before Today could be arranged (kept for older choices). */
  todayHidden: TodayCard[];
  /** Today as this person arranged it; null = the default for their kind of space. */
  todayLayout: TodayLayout | null;
  /** The Budget page as this person arranged it (WCW-227); null = everything, in the usual order. */
  budgetLayout: BudgetLayout | null;
  /** About you, from first-run setup (WCW-061). On this device only; null = not answered. */
  work: Work | null;
  /** Town or area, typed by you (optional). */
  area: string | null;
  /** Spaces whose "Bring your people" card on Today was closed (WCW-090). On this device only. */
  inviteHidden: string[];
  /** App language (WCW-099): "auto" follows the phone (./i18n). */
  language: "auto" | "en" | "cs" | "pl" | "uk" | "bg";
  /** Sunday minute (WCW-160): null = not asked yet, then the person's yes or no. On this device only. */
  sundayMinute: boolean | null;
  /** The Sunday ("YYYY-MM-DD") whose minute was done or put away. */
  sundayDone: string | null;
  /** WeCanEat (WCW-212), a beta each person turns on for this device; null = not asked yet. */
  meals: boolean | null;
  /** Rough cost and rough energy on meals: both off until asked for. */
  mealCost: boolean;
  mealKcal: boolean;
  /** The logging streak on Today (WCW-223). Off only hides it: the days still count. */
  logStreak: boolean;
  /** The week's points on Today (WCW-261); null = not chosen: as somebody left the logging streak before. Off hides the number, the rows stay. */
  score: boolean | null;
  /** The first ideas for long-term reminders on Today, put away (WCW-224). */
  remindIdeasOff: boolean;
  /** The calendar shows the whole month (WCW-226): the way you left it, so not a setting. */
  calendarMonth: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  accent: "plum",
  look: "paper",
  textSize: "m",
  motion: "auto",
  haptics: true,
  weekStart: "auto",
  clock: "auto",
  startScreen: "today",
  hidden: [],
  todayHidden: [],
  todayLayout: null,
  budgetLayout: null,
  work: null,
  area: null,
  inviteHidden: [],
  language: "auto",
  sundayMinute: null,
  sundayDone: null,
  meals: null,
  mealCost: false,
  mealKcal: false,
  logStreak: true,
  score: null,
  remindIdeasOff: false,
  calendarMonth: false,
};

export const showsScore = (p: Pick<Prefs, "score" | "logStreak">) => p.score ?? p.logStreak;

const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
const list = <T extends string>(v: unknown, allowed: readonly T[]): T[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is T => allowed.includes(x as T)))] : [];

/** Space ids: strings only, no repeats, capped so a damaged value can't grow without end. */
const idList = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80))].slice(-50) : [];

/** Anything unknown or damaged falls back to the default, field by field. */
export function parsePrefs(raw: string | null): Prefs {
  let o: Record<string, unknown> = {};
  try {
    const p = raw ? JSON.parse(raw) : {};
    if (p && typeof p === "object" && !Array.isArray(p)) o = p;
  } catch { /* damaged: defaults */ }
  const d = DEFAULT_PREFS;
  return {
    accent: pick(o.accent, ACCENTS.map((a) => a.id), d.accent),
    look: pick(o.look, LOOKS.map((l) => l.id), d.look),
    textSize: pick(o.textSize, ["s", "m", "l", "xl"] as const, d.textSize),
    motion: pick(o.motion, ["auto", "reduced"] as const, d.motion),
    haptics: typeof o.haptics === "boolean" ? o.haptics : d.haptics,
    weekStart: pick(o.weekStart, ["auto", "mon", "sun", "sat"] as const, d.weekStart),
    clock: pick(o.clock, ["auto", "12", "24"] as const, d.clock),
    startScreen: pick(o.startScreen, ["today", "calendar", "find-time", "spaces", "budget"] as const, d.startScreen),
    hidden: list(o.hidden, ["shopping", "polls", "expenses", "notes"] as const),
    todayHidden: list(o.todayHidden, WIDGETS),
    todayLayout: parseLayout(o.todayLayout),
    budgetLayout: parseBudgetLayout(o.budgetLayout),
    work: WORK_IDS.includes(o.work as Work) ? (o.work as Work) : null,
    area: cleanArea(o.area),
    inviteHidden: idList(o.inviteHidden),
    language: pick(o.language, ["auto", "en", "cs", "pl", "uk", "bg"] as const, d.language),
    sundayMinute: typeof o.sundayMinute === "boolean" ? o.sundayMinute : null,
    sundayDone: typeof o.sundayDone === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.sundayDone) ? o.sundayDone : null,
    meals: typeof o.meals === "boolean" ? o.meals : null,
    mealCost: o.mealCost === true,
    mealKcal: o.mealKcal === true,
    logStreak: o.logStreak !== false,
    score: typeof o.score === "boolean" ? o.score : null,
    remindIdeasOff: o.remindIdeasOff === true,
    calendarMonth: o.calendarMonth === true,
  };
}

let cacheRaw: string | null | undefined;
let cache: Prefs = DEFAULT_PREFS;
/** Set only when storage refuses a write: the choice still applies for this visit. */
let memory: Prefs | null = null;

/** Current preferences (defaults on the server and when storage is blocked). */
export function getPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  if (memory) return memory;
  let raw: string | null = null;
  try { raw = localStorage.getItem(PREFS_KEY); } catch { /* blocked storage: defaults */ }
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cache = parsePrefs(raw);
    // Age ranges are no longer kept (WCW-D102): an older build's answer is removed from the device.
    if (raw && /"ageRange"\s*:/.test(raw)) {
      try { localStorage.setItem(PREFS_KEY, (cacheRaw = JSON.stringify(cache))); } catch { /* blocked storage: it already reads as not set */ }
    }
  }
  return cache;
}

/** Mirror the visual choices onto <html> (same attributes as the boot script). */
export function applyPrefs(p: Prefs, root: HTMLElement = document.documentElement) {
  const set = (name: string, v: string | null) => (v === null ? root.removeAttribute(name) : root.setAttribute(name, v));
  set("data-accent", p.accent === "plum" ? null : p.accent);
  set("data-look", p.look === "paper" ? null : p.look);
  // The phone's status bar matches the style's page (theme-color metas, one per scheme).
  const canvas = (LOOKS.find((l) => l.id === p.look) ?? LOOKS[0]).canvas;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    m.content = (m.media || "").includes("dark") ? canvas[1] : canvas[0];
  });
  set("data-text", p.textSize === "m" ? null : p.textSize);
  set("data-motion", p.motion === "reduced" ? "reduced" : null);
  // What Astryx moves from script (rows that glide, folds, sheets) follows the phone's setting only,
  // unless it finds this mark around the thing it is about to move (WCW-219).
  document.body?.toggleAttribute("data-astryx-reduced-motion", p.motion === "reduced");
}

let fades = 0;
/**
 * A new theme, accent or style fades over the screen as one picture instead of snapping, above
 * all light to dark in a dark room (WCW-219). It is one cross-fade by the browser, not a
 * transition on every element: words and what they stand on change together, and it costs the
 * same on a slow phone. Only opacity, so it stays with reduced motion (html[data-recolour],
 * globals.css). A browser that can't switches at once.
 */
export function easeColours(change: () => void) {
  if (typeof document.startViewTransition !== "function") return change();
  const root = document.documentElement;
  const mine = ++fades;
  root.dataset.recolour = "";
  const fade = document.startViewTransition(change);
  fade.ready.catch(() => {}); // skipped by the next one: the colours are right either way
  fade.finished.catch(() => {}).then(() => { if (mine === fades) delete root.dataset.recolour; });
}

export function setPrefs(patch: Partial<Prefs>) {
  const next = { ...getPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    memory = null;
  } catch {
    memory = next;
  }
  const recolours = "accent" in patch || "look" in patch;
  if (recolours) easeColours(() => applyPrefs(next)); else applyPrefs(next);
  window.dispatchEvent(new Event(EVT));
}

/** Is anything set differently from a new phone? Setup answers, the language and the open month aren't settings. */
export const settingsChanged = (p: Prefs) => JSON.stringify({ ...p, work: null, area: null, language: DEFAULT_PREFS.language, calendarMonth: false }) !== JSON.stringify(DEFAULT_PREFS);

/** Resets how the app looks and behaves; your setup answers (about you) and language stay. */
export function resetPrefs() {
  const { work, area, language } = getPrefs();
  try {
    const keep = { work, area, ...(language !== "auto" && { language }) };
    if (work || area || language !== "auto") localStorage.setItem(PREFS_KEY, JSON.stringify(keep));
    else localStorage.removeItem(PREFS_KEY);
  } catch { /* ignore */ }
  memory = null;
  easeColours(() => applyPrefs(DEFAULT_PREFS));
  window.dispatchEvent(new Event(EVT));
}

/** Your setup answers, for the device export. */
export const aboutYou = () => { const { work, area } = getPrefs(); return { work, area }; };
/** Forgets your setup answers (device wipe, account deletion). */
export const clearAboutYou = () => setPrefs({ work: null, area: null });

const subscribe = (cb: () => void) => {
  const onStorage = (e: StorageEvent) => { if (e.key === PREFS_KEY || e.key === null) { applyPrefs(getPrefs()); cb(); } };
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", onStorage); };
};

/** Live preferences, updated across components and tabs. */
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, () => DEFAULT_PREFS);
}

export const isOn = (p: Prefs, f: Feature) => !p.hidden.includes(f);

/* ---------- Calendar and time ---------- */

const locale = () => (typeof navigator !== "undefined" ? navigator.language : "en-GB");

/** First day of the week from the locale: Intl.Locale#getWeekInfo (or the older weekInfo getter), else Monday. */
export function localeWeekStart(tag = locale()): 0 | 1 | 6 {
  try {
    const l = new Intl.Locale(tag) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const first = l.getWeekInfo?.().firstDay ?? l.weekInfo?.firstDay;
    if (first === 7) return 0;
    if (first === 6) return 6;
    return 1;
  } catch {
    return 1;
  }
}

/** 0 = Sunday, 1 = Monday, 6 = Saturday. */
export function weekStartDay(p: Prefs = getPrefs()): 0 | 1 | 6 {
  return p.weekStart === "mon" ? 1 : p.weekStart === "sun" ? 0 : p.weekStart === "sat" ? 6 : localeWeekStart();
}

/** undefined = follow the locale's clock. */
export function hour12(p: Prefs = getPrefs()): boolean | undefined {
  return p.clock === "12" ? true : p.clock === "24" ? false : undefined;
}

/**
 * Named feels (WCW-075: fuller haptics, founder 2026-12-15). Each kind means one
 * thing, so the feel teaches: `tap` a choice lands, `select` a lighter tick while
 * scrubbing or opening, `soft` a sheet let go, `success` something got done (double
 * pulse), `error` it didn't (three short knocks). iPhone plays one system tick per pulse.
 */
export const HAPTICS = { tap: 8, select: 5, soft: 6, success: [10, 60, 16], error: [18, 45, 18, 45, 18] } as const;
export type HapticKind = keyof typeof HAPTICS;

/**
 * A tiny haptic on phones that support it, unless switched off in Settings.
 * Android: the Vibration API. iPhone (Safari 18+, also Home Screen apps): Safari
 * has no Vibration API but plays the system tick when a native switch is toggled,
 * so a hidden `<input switch>` is toggled through its label. Elsewhere nothing happens.
 * Call it from a tap handler: browsers ignore haptics outside a user gesture.
 */
export function haptic(kind: HapticKind | number = "tap") {
  if (typeof navigator === "undefined" || !getPrefs().haptics) return;
  const pattern = typeof kind === "number" ? kind : HAPTICS[kind];
  if (typeof navigator.vibrate === "function") {
    try { navigator.vibrate(pattern as number | number[]); } catch { /* not allowed here */ }
    return;
  }
  iosTick(typeof pattern === "number" ? 1 : Math.ceil(pattern.length / 2));
}

function iosTick(times: number) {
  if (typeof document === "undefined" || !/iP(hone|ad|od)/.test(navigator.userAgent)) return;
  try {
    const label = document.createElement("label");
    label.ariaHidden = "true";
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    let left = times - 1;
    if (left <= 0) { label.remove(); return; }
    const id = setInterval(() => { label.click(); if (--left <= 0) { clearInterval(id); label.remove(); } }, 70);
  } catch { /* nothing to feel */ }
}

/** Reduced motion: the person's choice here, or the OS setting. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return getPrefs().motion === "reduced" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
