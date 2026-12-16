/**
 * When the app offers Pro on its own (WCW-140, plan doc "Pro paywall: when and
 * how we ask"). Pro sells best at the moments people decide: right after they
 * set up a group, when the first person joins, on a later app open, and
 * honestly before and after a trial ends. Never in Settings only, never nagging.
 *
 * Rules (all here, unit-tested; no framework imports):
 * - Only for a shared space this person can buy for (owner or admin). Members
 *   who can't buy never get an unasked sheet; paid spaces never do.
 * - At most one unasked sheet a day, whatever the moment.
 * - welcome / joined / trial_ending / trial_ended: once per space, ever.
 * - open (on a later app open): not in the first day on this device, then at
 *   most once every 5 days (counted from any sheet) and 3 times in 30 days; two "Not now" in a row
 *   pause it for 21 days.
 * - The caller says when the screen is busy (tour, tip, menu, another sheet).
 */

export type ProMoment = "welcome" | "joined" | "open" | "trial_ending" | "trial_ended";

/** Moments switched on. Founder decision WCW-D93 picks which ones ship. */
export const MOMENTS_ON: Readonly<Record<ProMoment, boolean>> = {
  welcome: true,
  joined: true,
  open: true,
  trial_ending: true,
  trial_ended: true,
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Unasked sheets of any kind: one a day. 20 h so a fixed daily habit still gets it. */
export const ANY_GAP_MS = 20 * HOUR;
/** No app-open reminder in the first day on this device. */
export const OPEN_AFTER_MS = DAY;
export const OPEN_GAP_MS = 5 * DAY;
export const OPEN_WINDOW_MS = 30 * DAY;
export const OPEN_MAX_IN_WINDOW = 3;
export const NOT_NOW_PAUSE = 2;
export const PAUSE_MS = 21 * DAY;
/** The trial-ending sheet shows from this many days left (day 5 of 7). */
export const ENDING_DAYS = 2;
/** The trial-ended sheet only within a week of the end. */
export const ENDED_WINDOW_MS = 7 * DAY;

/** Device record, kept in localStorage `wcw-pro-moments`. Space ids and times only. */
export interface MomentState {
  /** First time this device ran the app with the moments on. */
  firstSeen: number;
  /** Last unasked sheet of any kind. */
  lastAt: number | null;
  /** "<moment>:<spaceId>" for the once-per-space moments already shown. */
  once: string[];
  /** When the open reminder showed, newest last (pruned to the window). */
  opens: number[];
  /** "Not now" taps in a row on the open reminder. */
  notNows: number;
  pausedUntil: number | null;
}

export function freshState(now: number): MomentState {
  return { firstSeen: now, lastAt: null, once: [], opens: [], notNows: 0, pausedUntil: null };
}

/** What the app knows about one shared space when it decides. */
export interface SpaceFacts {
  id: string;
  /** Shared, not the personal space. */
  shared: boolean;
  /** This person can start the trial or buy: owner (or admin, from the server). */
  canBuy: boolean;
  /** Paid Pro. */
  paid: boolean;
  /** Server says the free trial may start now (admin, unused, experiment on). */
  canStartTrial: boolean;
  /** Trial clock from the server, if one ever ran. */
  trial: null | { endsAt: number };
  /** People in the space who joined with an account, you included. */
  joinedPeople: number;
}

export interface MomentInput {
  now: number;
  state: MomentState;
  spaces: readonly SpaceFacts[];
  /** Setup is done (the tour may still be on screen: that is `busy`). */
  onboarded: boolean;
  busy: boolean;
  on?: Readonly<Record<ProMoment, boolean>>;
}

export interface MomentPick {
  moment: ProMoment;
  spaceId: string;
  /** "trial": offer the free trial (no card). "plans": point to the Pro page. */
  offer: "trial" | "plans";
  /** For trial_ending: whole days left, counted up. */
  daysLeft?: number;
}

const has = (s: MomentState, m: ProMoment, id: string) => s.once.includes(`${m}:${id}`);

function trialPhase(t: SpaceFacts["trial"], now: number): { phase: "none" } | { phase: "running"; daysLeft: number } | { phase: "ended"; endedAt: number } {
  if (!t || !Number.isFinite(t.endsAt)) return { phase: "none" };
  if (now >= t.endsAt) return { phase: "ended", endedAt: t.endsAt };
  return { phase: "running", daysLeft: Math.max(1, Math.ceil((t.endsAt - now) / DAY)) };
}

/** The one sheet to show now, or null. Order: trial ended, trial ending, welcome, joined, open. */
export function pickMoment(i: MomentInput): MomentPick | null {
  const on = i.on ?? MOMENTS_ON;
  const s = i.state;
  if (!i.onboarded || i.busy) return null;
  if (s.lastAt !== null && i.now - s.lastAt < ANY_GAP_MS) return null;
  const buyable = i.spaces.filter((x) => x.shared && x.canBuy && !x.paid);
  if (!buyable.length) return null;

  if (on.trial_ended)
    for (const x of buyable) {
      const p = trialPhase(x.trial, i.now);
      if (p.phase === "ended" && i.now - p.endedAt < ENDED_WINDOW_MS && !has(s, "trial_ended", x.id))
        return { moment: "trial_ended", spaceId: x.id, offer: "plans" };
    }
  if (on.trial_ending)
    for (const x of buyable) {
      const p = trialPhase(x.trial, i.now);
      if (p.phase === "running" && p.daysLeft <= ENDING_DAYS && !has(s, "trial_ending", x.id))
        return { moment: "trial_ending", spaceId: x.id, offer: "plans", daysLeft: p.daysLeft };
    }
  const trialable = buyable.filter((x) => x.canStartTrial && !x.trial);
  if (on.welcome) {
    const x = trialable.find((y) => !has(s, "welcome", y.id));
    if (x) return { moment: "welcome", spaceId: x.id, offer: "trial" };
  }
  if (on.joined) {
    const x = trialable.find((y) => y.joinedPeople >= 2 && !has(s, "joined", y.id));
    if (x) return { moment: "joined", spaceId: x.id, offer: "trial" };
  }
  if (on.open && openAllowed(s, i.now)) {
    // Spaces that are Free right now: no trial running.
    const free = buyable.filter((x) => trialPhase(x.trial, i.now).phase !== "running");
    const x = free.find((y) => y.canStartTrial && !y.trial) ?? free[0];
    if (x) return { moment: "open", spaceId: x.id, offer: x.canStartTrial && !x.trial ? "trial" : "plans" };
  }
  return null;
}

export function openAllowed(s: MomentState, now: number): boolean {
  if (now - s.firstSeen < OPEN_AFTER_MS) return false;
  if (s.pausedUntil !== null && now < s.pausedUntil) return false;
  // Any other sheet also resets the 5-day gap, so welcome is never followed by a reminder the next day.
  if (s.lastAt !== null && now - s.lastAt < OPEN_GAP_MS) return false;
  const recent = s.opens.filter((t) => now - t < OPEN_WINDOW_MS);
  if (recent.length >= OPEN_MAX_IN_WINDOW) return false;
  const last = recent.length ? Math.max(...recent) : null;
  return last === null || now - last >= OPEN_GAP_MS;
}

/** Record that a sheet showed. Call once, when it opens. */
export function afterShown(s: MomentState, pick: MomentPick, now: number): MomentState {
  const next: MomentState = { ...s, lastAt: now, once: s.once, opens: s.opens };
  if (pick.moment === "open") next.opens = [...s.opens.filter((t) => now - t < OPEN_WINDOW_MS), now];
  else next.once = [...s.once, `${pick.moment}:${pick.spaceId}`].slice(-200);
  return next;
}

/** Record how it closed: "later" = Not now or swiped away; "go" = started the trial or opened Pro. */
export function afterClosed(s: MomentState, pick: MomentPick, outcome: "later" | "go", now: number): MomentState {
  if (pick.moment !== "open") return s;
  if (outcome === "go") return { ...s, notNows: 0 };
  const notNows = s.notNows + 1;
  return notNows >= NOT_NOW_PAUSE ? { ...s, notNows: 0, pausedUntil: now + PAUSE_MS } : { ...s, notNows };
}

export function parseMomentState(raw: string | null, now: number): MomentState {
  if (!raw) return freshState(now);
  try {
    const v = JSON.parse(raw) as Partial<MomentState>;
    if (!v || typeof v !== "object") return freshState(now);
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
    return {
      firstSeen: num(v.firstSeen) ?? now,
      lastAt: num(v.lastAt),
      once: Array.isArray(v.once) ? v.once.filter((x): x is string => typeof x === "string").slice(-200) : [],
      opens: Array.isArray(v.opens) ? v.opens.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).slice(-10) : [],
      notNows: Math.max(0, Math.floor(num(v.notNows) ?? 0)),
      pausedUntil: num(v.pausedUntil),
    };
  } catch {
    return freshState(now);
  }
}
