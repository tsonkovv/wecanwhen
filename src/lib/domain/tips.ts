/**
 * Tips for hidden features (WCW-106): which tip to show, and when. Pure logic,
 * no framework imports. Words live in ../tipContent.ts, the device-local record
 * in ../tips.ts, the bubble in components/app/TipBubble.tsx, the replay list at
 * /app/tips.
 *
 * A tip points at one thing on screen the first time it is there, says how to
 * use it in a line, and waits for the person to try it. Trying it (the feature
 * calls tipDone(id)) is the payoff; a feature someone already found on their own
 * never gets a tip at all.
 */

export type TipDemo = "hold" | "swipe" | "type" | "drag" | "tap";

export interface TipDef {
  id: string;
  /** CSS selector of what the tip points at; the first one fully on screen is used. */
  at: string;
  /** Only on paths starting with this. */
  on?: string;
  /** The name of that screen, as its own heading says it: the Tips page puts it before the words. */
  place?: string;
  title: string;
  body: string;
  /** Said instead of `body` with a mouse (no touch screen), e.g. "Right-click…". */
  bodyMouse?: string;
  /** Said when the person does it while the tip is open. */
  done: string;
  /** The little drawing that shows the gesture. */
  demo?: TipDemo;
  /** A finger gesture with no mouse equivalent: never shown with a mouse. */
  touchOnly?: boolean;
  /** Only while the app is in English (the quick-entry readers understand English only). */
  englishOnly?: boolean;
  /** Shown only after these tips were tried or shown, so tips come one idea at a time. */
  after?: string[];
}

/** Stored per device (not per account): it is about what this screen has shown. */
export interface TipState {
  /** Tips already shown once. */
  seen: string[];
  /** Things the person has done at least once (with or without a tip). */
  tried: string[];
  /** When the last tip was shown (ms). */
  lastAt: number;
  /** "Show tips as I go" switched off in Tips. */
  off: boolean;
}

export const EMPTY_TIPS: TipState = { seen: [], tried: [], lastAt: 0, off: false };

/** At most one tip in this long, so tips never pile up on a busy first visit. */
export const TIP_GAP_MS = 90_000;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : []);

export function parseTipState(raw: string | null): TipState {
  if (!raw) return { ...EMPTY_TIPS };
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object") return { ...EMPTY_TIPS };
    return { seen: strings(v.seen), tried: strings(v.tried), lastAt: Number.isFinite(v.lastAt) ? Number(v.lastAt) : 0, off: v.off === true };
  } catch {
    return { ...EMPTY_TIPS };
  }
}

const add = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

export const markSeen = (s: TipState, id: string, now: number): TipState => ({ ...s, seen: add(s.seen, id), lastAt: now });
export const markTried = (s: TipState, id: string): TipState => (s.tried.includes(id) ? s : { ...s, tried: add(s.tried, id) });
/** "Show tips again": every tip may show once more; what was tried stays tried. */
export const replayAll = (s: TipState): TipState => ({ ...s, seen: [], lastAt: 0, off: false });

export const isKnown = (s: TipState, id: string) => s.seen.includes(id) || s.tried.includes(id);

export interface TipContext {
  path: string;
  /** A touch screen (coarse pointer). */
  touch: boolean;
  english: boolean;
  now: number;
  /** Whether a selector has something on screen right now. */
  onScreen: (selector: string) => boolean;
}

/** Can this tip apply on this device at all (for the list in Tips too)? */
export function tipFits(t: TipDef, c: Pick<TipContext, "touch" | "english">): boolean {
  return !(t.touchOnly && !c.touch) && !(t.englishOnly && !c.english);
}

/** The one tip to show now, or null. Registry order is priority order. */
export function pickTip(tips: readonly TipDef[], s: TipState, c: TipContext): TipDef | null {
  if (s.off || c.now - s.lastAt < TIP_GAP_MS) return null;
  for (const t of tips) {
    if (isKnown(s, t.id) || !tipFits(t, c)) continue;
    if (t.on && !c.path.startsWith(t.on)) continue;
    if (t.after?.some((a) => !isKnown(s, a))) continue;
    if (c.onScreen(t.at)) return t;
  }
  return null;
}

/** How many of the tips that fit this device have been tried. */
export function triedCount(tips: readonly TipDef[], s: TipState, c: Pick<TipContext, "touch" | "english">): { tried: number; total: number } {
  const fit = tips.filter((t) => tipFits(t, c));
  return { tried: fit.filter((t) => s.tried.includes(t.id)).length, total: fit.length };
}

/** What a new person has done so far, counted from their data (no extra tracking). */
export interface StartFacts {
  /** Free or busy times they marked themselves. */
  marked: number;
  plans: number;
  /** Someone else joined one of their spaces with an account. */
  joined: boolean;
  /** To-dos, chores and groceries in any space. */
  listed: number;
}

export type StartStepId = "mark" | "plan" | "invite" | "list";

/** The first-steps path on Tips: four things that make the app useful, ticked as they happen. */
export function startSteps(f: StartFacts): { id: StartStepId; done: boolean }[] {
  return [
    { id: "mark", done: f.marked > 0 },
    { id: "invite", done: f.joined },
    { id: "plan", done: f.plans > 0 },
    { id: "list", done: f.listed > 0 },
  ];
}
