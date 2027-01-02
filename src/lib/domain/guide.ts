/**
 * Highlight tour and "What's new" (WCW-034): which guide to show, and when.
 * Pure logic, no framework imports. Content lives in ../guideContent.ts, the
 * device-local "seen" record in ../guide.ts, the spotlight UI in
 * components/app/Spotlight.tsx.
 */

/** One spotlight card. Without a target (or when the target isn't on screen) the card is centred. */
export interface GuideStep {
  /** Matches a `data-tour="…"` attribute in the UI. */
  target?: string;
  /** Page to open first, e.g. "/app/find-time". */
  route?: string;
  title: string;
  body: string;
  /** The Home Screen install card (WCW-048): its steps depend on the device. */
  install?: boolean;
  /** The notifications card (WCW-059): its main button asks the browser for permission. */
  notify?: boolean;
  /** The part of the app it is about (Settings → Features you use): left out for whoever switched that off. */
  feature?: string;
  /** About something that is only there with somebody else in the space on screen (or in one of them, with all on screen), by name or with an account of their own: left out until then. */
  company?: "named" | "joined";
}

/** Where the person is, for the install steps. "ios-inapp" is a browser inside another app (Instagram, Gmail…). */
export type InstallPlatform = "ios" | "ios-inapp" | "android" | "desktop";

/**
 * The install card, unless the app is already installed, or on a computer whose
 * browser can't install it (nothing useful to show there). On a phone it comes
 * first, straight after sign-up (WCW-131): the person then signs in once in the
 * Home Screen app and takes the tour there. On a computer it stays last.
 */
export function withInstallStep(steps: GuideStep[], install: GuideStep, { standalone, platform, canPrompt }: { standalone: boolean; platform: InstallPlatform; canPrompt: boolean }): GuideStep[] {
  if (standalone || (platform === "desktop" && !canPrompt)) return steps;
  return platform === "desktop" ? [...steps, install] : [install, ...steps];
}

/**
 * The first-run tour, at most 3 cards (funnel brief 2026-12-19): on a phone the
 * install card, Today and Add; on a computer Today, Add and Calendar (or the
 * install card last, where the browser can install). Shown only
 * after the first plan, so the install ask never comes before any value.
 */
export const TOUR_MAX = 3;
const TOUR_PICK = ["nav-today", "add", "nav-calendar"];
export function shortTour(steps: GuideStep[]): GuideStep[] {
  const install = steps.filter((s) => s.install);
  const rest = steps.filter((s) => s.target && TOUR_PICK.includes(s.target)).sort((a, b) => TOUR_PICK.indexOf(a.target!) - TOUR_PICK.indexOf(b.target!));
  const keep = rest.slice(0, TOUR_MAX - install.length);
  return steps[0]?.install ? [...install, ...keep] : [...keep, ...install];
}

/** The highlights of one release, shown once after the update lands on a device. */
export interface ReleaseNote {
  /** The release version these highlights ship in, e.g. "0.4.0". */
  version: string;
  highlights: GuideStep[];
}

/** Stored per device (not per account): it is about what this screen has already shown. */
export interface GuideState {
  tourDone: boolean;
  /** Newest release-note version already shown on this device. */
  seen: string | null;
}

export type GuidePlan = { kind: "tour" } | { kind: "whatsNew"; notes: ReleaseNote[] } | null;

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)/;

/** Orders "x.y.z" versions; anything that isn't one sorts first. */
export function compareVersions(a: string, b: string): number {
  const x = a.match(SEMVER);
  const y = b.match(SEMVER);
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d) return d;
  }
  return 0;
}

/** Is this part of the app (Settings → Features you use) switched on here? "named", "joined": is there somebody else, have they joined? */
type Uses = (feature: string) => boolean;
const isFor = (uses: Uses) => (h: GuideStep) => (!h.feature || uses(h.feature)) && (!h.company || uses(h.company));

/** Release notes newer than `seen`, newest first. A release that is only about parts switched off here has nothing to show. */
export function unseenNotes(notes: readonly ReleaseNote[], seen: string | null, uses: Uses = () => true): ReleaseNote[] {
  return notes
    .filter((n) => n.highlights.some(isFor(uses)) && (seen === null || compareVersions(n.version, seen) > 0))
    .sort((a, b) => compareVersions(b.version, a.version));
}

export function newestVersion(notes: readonly ReleaseNote[]): string | null {
  return notes.reduce<string | null>((v, n) => (v === null || compareVersions(n.version, v) > 0 ? n.version : v), null);
}

export function parseGuideState(raw: string | null): GuideState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    return { tourDone: v.tourDone !== false, seen: typeof v.seen === "string" ? v.seen : null };
  } catch {
    return null;
  }
}

/**
 * What to show when the planner opens.
 *  - Someone who just finished first-run setup on this device gets the tour.
 *  - Someone who used the app before guides existed gets the newest highlights only
 *    (one of which points at the tour), never a backlog of every release.
 *  - Everyone else gets the highlights of releases they haven't seen yet.
 */
export function planGuide({ state, freshUser, notes, uses }: { state: GuideState | null; freshUser: boolean; notes: readonly ReleaseNote[]; uses?: Uses }): GuidePlan {
  if (freshUser && !state?.tourDone) return { kind: "tour" };
  // A tour that opened but was never finished or skipped (the app was closed mid-way):
  // offer the tour again, never a "What's new" list of releases older than this user.
  if (state && !state.tourDone) return { kind: "tour" };
  if (!state) {
    // Nobody here before guides existed any more (they shipped 2026-12-14): a device with
    // no record is a new person, who gets the short tour, never a "What's new" list.
    return freshUser || notes.length ? { kind: "tour" } : null;
  }
  const unseen = unseenNotes(notes, state.seen, uses);
  return unseen.length ? { kind: "whatsNew", notes: unseen } : null;
}

/** The state to store as soon as the first-run tour opens: everything released so far is already "seen" by a new user. */
export function tourStarted(state: GuideState | null, notes: readonly ReleaseNote[]): GuideState {
  return { tourDone: state?.tourDone ?? false, seen: newestVersion(notes) ?? state?.seen ?? null };
}

/** The state to store once a guide closes (finished or skipped: both count as seen). */
export function afterGuide(state: GuideState | null, kind: "tour" | "whatsNew", notes: readonly ReleaseNote[]): GuideState {
  const newest = newestVersion(notes);
  const seen = state?.seen && newest && compareVersions(state.seen, newest) > 0 ? state.seen : newest ?? state?.seen ?? null;
  return { tourDone: kind === "tour" || (state?.tourDone ?? true), seen };
}

/** Highlights to walk through, newest release first, capped so a long absence stays a short tour. */
export function whatsNewSteps(notes: readonly ReleaseNote[], { max = 5, uses = () => true }: { max?: number; uses?: Uses } = {}): GuideStep[] {
  return notes.flatMap((n) => n.highlights).filter(isFor(uses)).slice(0, max);
}
