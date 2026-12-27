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
import { remindFrom } from "./proCheckout";
import { daysBetween } from "./proExperiment";


export type ProMoment = "welcome" | "joined" | "open" | "trial_ending" | "trial_ended" | "gift_ending" | "gift_ended" | ProTrigger;

/**
 * Contextual triggers (WCW-189, WCW-D111, Muse queue item 5: "Free finds the
 * time, Pro handles the rest"). The app fires one right after an aha moment;
 * the registry below decides whether an offer may show:
 * - kept: the plan-kept celebration ("It happened").
 * - rota: a rota kept going (new pattern or a change to it).
 * - sunday: the Sunday minute lands on "This week has a plan".
 * - limit: a Free limit was hit (the space is full).
 * - space_cap: "New space" tapped while already running the Free shared spaces
 *   (WCW-202, WCW-D120 M3): Pro on one of them stops it counting.
 * Never fired from the /t answer, the overlap reveal, the first plan or an invite.
 */
export type ProTrigger = "kept" | "rota" | "sunday" | "limit" | "space_cap";
export const PRO_TRIGGERS: readonly ProTrigger[] = ["kept", "rota", "sunday", "limit", "space_cap"];
export const isProTrigger = (x: unknown): x is ProTrigger => (PRO_TRIGGERS as readonly unknown[]).includes(x);

/**
 * The registry: every offer the app shows on its own, and what kind it is.
 * - "early": before the aha (WCW-D93). Muse queue item 5 says never before the
 *   aha; they stay on until Plamen answers (AHA_ONLY below), never silently off.
 * - "lifecycle": the honest trial-ending / trial-ended notes.
 * - "aha": the contextual triggers.
 * Passive surfaces (Today's Pro card, the Pro chip, "Part of Pro" locks, the
 * space-full card, the locked-feature sheet) are tapped, not unasked: not here.
 */
export const REGISTRY: Readonly<Record<ProMoment, { kind: "early" | "lifecycle" | "aha"; label: string }>> = {
  welcome: { kind: "early", label: "Trial offer right after setup" },
  joined: { kind: "early", label: "Trial offer when the first person joins" },
  open: { kind: "early", label: "Reminder on a later app open" },
  trial_ending: { kind: "lifecycle", label: "Trial ends in 2 days" },
  trial_ended: { kind: "lifecycle", label: "Trial ended" },
  gift_ending: { kind: "lifecycle", label: "Gifted Pro ends in 14 days (WCW-194)" },
  gift_ended: { kind: "lifecycle", label: "Gifted Pro ended" },
  kept: { kind: "aha", label: "After a plan was kept" },
  rota: { kind: "aha", label: "After a rota was set or changed" },
  sunday: { kind: "aha", label: "After the Sunday minute found this week's plan" },
  limit: { kind: "aha", label: "A Free limit was hit" },
  space_cap: { kind: "aha", label: "New space tapped at the Free cap of shared spaces" },
};

/**
 * Plamen's answer on "switch off the offers before the aha?" (card 2026-12-20
 * 11:07 UTC, "Aha only (Muse rule)", WCW-D111): with the triggers on, the early
 * moments are off and the close button works at once. The rollback flag brings
 * back the WCW-D93 set (early moments on, 3 s close wait, no triggers).
 */
export const AHA_ONLY = true;

/** WCW-D93 as it shipped (PR 275/277): what the rollback flag returns to. */
export const D93_MOMENTS: Readonly<Record<ProMoment, boolean>> = {
  welcome: true,
  joined: true,
  open: true,
  trial_ending: true,
  trial_ended: true,
  gift_ending: true,
  gift_ended: true,
  kept: false,
  rota: false,
  sunday: false,
  limit: false,
  space_cap: false,
};

/** Moments switched on with the triggers. Kill rule (queue item 5): a trigger under 1% trial starts after 500 views, or with complaints rising, goes off here. */
export const MOMENTS_ON: Readonly<Record<ProMoment, boolean>> = {
  welcome: !AHA_ONLY,
  joined: !AHA_ONLY,
  open: !AHA_ONLY,
  trial_ending: true,
  trial_ended: true,
  gift_ending: true,
  gift_ended: true,
  kept: true,
  rota: true,
  sunday: true,
  limit: true,
  space_cap: true,
};

/** Which moments run in this build. */
export const momentsFor = (triggersOn: boolean) => (triggersOn ? MOMENTS_ON : D93_MOMENTS);
/** How long the close button waits (Plamen 2026-12-16 asked for 3 s; aha only = at once). */
export const closeWaitMs = (triggersOn: boolean) => (triggersOn && AHA_ONLY ? 0 : 3000);

/** The contextual triggers (rollback flag NEXT_PUBLIC_PRO_TRIGGERS, src/lib/proTriggers.ts). Off = only the moments above that are not "aha". */
export function proTriggersOn(flag: string | undefined): boolean {
  const v = (flag ?? "").trim().toLowerCase();
  return !(v === "off" || v === "0" || v === "false");
}

/** The same trigger for the same space at most once in this many days. */
export const TRIGGER_GAP_MS: Readonly<Record<ProTrigger, number>> = {
  kept: 14 * 24 * 60 * 60 * 1000,
  rota: 14 * 24 * 60 * 60 * 1000,
  sunday: 14 * 24 * 60 * 60 * 1000,
  limit: 7 * 24 * 60 * 60 * 1000,
  space_cap: 7 * 24 * 60 * 60 * 1000,
};

/**
 * Pro can be bought for each space a person runs (WCW-D120 M2 b, issue 370,
 * migration 20261221153000_pro_each_space). While this was true, the third-space offer stayed
 * away from someone who already had a paid space they run, because checkout refused a second
 * paid space. Set back to true only if the one-paid-space rule ever returns on the server.
 */
export const ONE_PAID_SPACE_PER_PERSON = false;
/** Two "Not now" in a row on one trigger pause that trigger for 30 days. */
export const TRIGGER_PAUSE_AFTER = 2;
export const TRIGGER_PAUSE_MS = 30 * 24 * 60 * 60 * 1000;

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
/** The trial-ended sheet only within a week of the end. */
export const ENDED_WINDOW_MS = 7 * DAY;
/** A year gift (WCW-194): the heads-up comes this many days before its Pro ends. */
export const GIFT_ENDING_DAYS = 14;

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
  /** "<trigger>:<spaceId>" → when that trigger last showed for that space. */
  triggers: Record<string, number>;
  /** "Not now" in a row, per trigger. */
  triggerNotNows: Partial<Record<ProTrigger, number>>;
  /** Trigger paused until (after two "Not now" in a row). */
  triggerPaused: Partial<Record<ProTrigger, number>>;
  /** spaceId → when that space's gifted Pro ends (WCW-194), remembered so the "ended" note works after the server stops reporting it. */
  gifts?: Record<string, number>;
}

export function freshState(now: number): MomentState {
  return { firstSeen: now, lastAt: null, once: [], opens: [], notNows: 0, pausedUntil: null, triggers: {}, triggerNotNows: {}, triggerPaused: {} };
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
  /** These people have had a first time free together or a first plan (people.hasShared, WCW-252). */
  hadTime?: boolean;
  /** A year gift gives this space Pro until then (status line kind "gift" with an end; WCW-194). */
  giftEndsAt?: number | null;
  /** This person runs the space (owner), so it counts toward their Free shared spaces. */
  owned?: boolean;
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
  /** Days left: for trial_ending by date, as on the strip; for gift_ending whole days, counted up. */
  daysLeft?: number;
  /** For gift_ending: when the gifted Pro ends. */
  endsAt?: number;
}

const has = (s: MomentState, m: ProMoment, id: string) => s.once.includes(`${m}:${id}`);

function trialPhase(t: SpaceFacts["trial"], now: number): { phase: "none" } | { phase: "running"; daysLeft: number } | { phase: "ended"; endedAt: number } {
  if (!t || !Number.isFinite(t.endsAt)) return { phase: "none" };
  if (now >= t.endsAt) return { phase: "ended", endedAt: t.endsAt };
  return { phase: "running", daysLeft: Math.max(1, daysBetween(now, t.endsAt)) };
}

/**
 * Remember when gifted Pro ends per space (WCW-194). The server stops naming a
 * gift once it ended, so the "ended" note needs this. Keeps 50 spaces at most.
 */
export function rememberGifts(s: MomentState, spaces: readonly SpaceFacts[]): MomentState {
  const next: Record<string, number> = { ...(s.gifts ?? {}) };
  let changed = false;
  for (const x of spaces)
    if (x.giftEndsAt != null && Number.isFinite(x.giftEndsAt) && next[x.id] !== x.giftEndsAt) { next[x.id] = x.giftEndsAt; changed = true; }
  if (!changed) return s;
  return { ...s, gifts: Object.fromEntries(Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, 50)) };
}

/** The one sheet to show now, or null. Order: gift ending, gift ended, trial ended, trial ending, welcome, joined, open. */
export function pickMoment(i: MomentInput): MomentPick | null {
  const on = i.on ?? MOMENTS_ON;
  const s = i.state;
  if (!i.onboarded || i.busy) return null;
  if (s.lastAt !== null && i.now - s.lastAt < ANY_GAP_MS) return null;
  // Gifted Pro (WCW-194). Ending: a heads-up to whoever runs the space, no offer (it can't be bought while the gift runs).
  if (on.gift_ending)
    for (const x of i.spaces) {
      const end = x.giftEndsAt;
      if (!x.shared || !x.canBuy || end == null || !Number.isFinite(end) || end <= i.now) continue;
      const daysLeft = Math.max(1, Math.ceil((end - i.now) / DAY));
      if (daysLeft <= GIFT_ENDING_DAYS && !has(s, "gift_ending", x.id))
        return { moment: "gift_ending", spaceId: x.id, offer: "plans", daysLeft, endsAt: end };
    }
  const buyable = i.spaces.filter((x) => x.shared && x.canBuy && !x.paid);
  if (!buyable.length) return null;

  // Ended: the space is Free again; within a week, once, say so and show Pro.
  if (on.gift_ended)
    for (const x of buyable) {
      const end = s.gifts?.[x.id];
      if (end != null && i.now >= end && i.now - end < ENDED_WINDOW_MS && !has(s, "gift_ended", x.id))
        return { moment: "gift_ended", spaceId: x.id, offer: "plans" };
    }

  if (on.trial_ended)
    for (const x of buyable) {
      const p = trialPhase(x.trial, i.now);
      if (p.phase === "ended" && i.now - p.endedAt < ENDED_WINDOW_MS && !has(s, "trial_ended", x.id))
        return { moment: "trial_ended", spaceId: x.id, offer: "plans" };
    }
  if (on.trial_ending)
    for (const x of buyable) {
      const p = trialPhase(x.trial, i.now);
      if (p.phase === "running" && i.now >= remindFrom(x.trial!.endsAt) && !has(s, "trial_ending", x.id))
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

export interface TriggerInput {
  now: number;
  state: MomentState;
  trigger: ProTrigger;
  /** The space the aha happened in, when the caller knows it. */
  spaceId?: string | null;
  spaces: readonly SpaceFacts[];
  /** This person has marked some time (inviteFirst.hasMarkedTime): the first value came first. */
  markedTime: boolean;
  /** An offer already showed in this visit (max 1 per visit, whatever the kind). */
  shownThisVisit: boolean;
  busy: boolean;
  on?: Readonly<Record<ProMoment, boolean>>;
}

/**
 * Whether a contextual offer may show now, and for which space. The teaser
 * (what Free just did) already happened; the offer is the exact Pro action.
 * Rules: max 1 offer per visit; never before time is marked; never while
 * another sheet, tip or menu is up; only for a Free shared space you can buy
 * for, not during a running trial; kept/rota/sunday need a first time or plan together there;
 * the same trigger once per space per TRIGGER_GAP_MS; two "Not now" in a row
 * pause the trigger for 30 days. The daily gap of unasked sheets does not
 * apply: this answers something the person just did.
 */
export function pickTrigger(i: TriggerInput): MomentPick | null {
  const on = i.on ?? MOMENTS_ON;
  const t = i.trigger;
  const s = i.state;
  if (!on[t] || i.shownThisVisit || i.busy || !i.markedTime) return null;
  const until = s.triggerPaused[t];
  if (until !== undefined && i.now < until) return null;
  if (t === "space_cap") {
    // Which space gets Pro is picked on the sheet; the gap and pause apply to the offer as a whole.
    if (ONE_PAID_SPACE_PER_PERSON && i.spaces.some((x) => x.shared && x.owned && x.paid)) return null;
    const choices = spaceCapChoices(i.spaces, i.now);
    if (!choices.length || (s.triggers[SPACE_CAP_KEY] ?? -Infinity) > i.now - TRIGGER_GAP_MS.space_cap) return null;
    // Only paid Pro stops a space counting (private.active_owned_count): a free trial would not let them start the new one.
    return { moment: t, spaceId: choices[0].id, offer: "plans" };
  }
  const ok = (x: SpaceFacts) =>
    x.shared && x.canBuy && !x.paid
    && trialPhase(x.trial, i.now).phase !== "running"
    && (t === "limit" || x.hadTime !== false)
    && !((s.triggers[`${t}:${x.id}`] ?? -Infinity) > i.now - TRIGGER_GAP_MS[t]);
  const x = i.spaceId ? i.spaces.find((y) => y.id === i.spaceId && ok(y)) : i.spaces.find(ok);
  if (!x) return null;
  return { moment: t, spaceId: x.id, offer: x.canStartTrial && !x.trial ? "trial" : "plans" };
}

/** The space_cap offer's record in `triggers` (one per person, not per space). */
export const SPACE_CAP_KEY = "space_cap:*";

/**
 * Spaces the third-space offer can put Pro on: shared spaces this person runs, Free, not in a
 * running trial (the same "not during a trial" rule as the other triggers). Company not needed.
 */
export function spaceCapChoices(spaces: readonly SpaceFacts[], now: number): SpaceFacts[] {
  return spaces.filter((x) => x.shared && x.owned && x.canBuy && !x.paid && trialPhase(x.trial, now).phase !== "running");
}

/** Record that a sheet showed. Call once, when it opens. */
export function afterShown(s: MomentState, pick: MomentPick, now: number): MomentState {
  const next: MomentState = { ...s, lastAt: now, once: s.once, opens: s.opens };
  if (isProTrigger(pick.moment)) {
    // A contextual offer doesn't restart the daily gap for the scheduled ones (it answered an action), but it is recorded per trigger.
    const key = pick.moment === "space_cap" ? SPACE_CAP_KEY : `${pick.moment}:${pick.spaceId}`;
    return { ...s, triggers: { ...pruneTriggers(s.triggers, now), [key]: now } };
  }
  if (pick.moment === "open") next.opens = [...s.opens.filter((t) => now - t < OPEN_WINDOW_MS), now];
  else next.once = [...s.once, `${pick.moment}:${pick.spaceId}`].slice(-200);
  return next;
}

/** Record how it closed: "later" = Not now or swiped away; "go" = started the trial or opened Pro. */
export function afterClosed(s: MomentState, pick: MomentPick, outcome: "later" | "go", now: number): MomentState {
  if (isProTrigger(pick.moment)) {
    const t = pick.moment;
    if (outcome === "go") return { ...s, triggerNotNows: { ...s.triggerNotNows, [t]: 0 } };
    const n = (s.triggerNotNows[t] ?? 0) + 1;
    return n >= TRIGGER_PAUSE_AFTER
      ? { ...s, triggerNotNows: { ...s.triggerNotNows, [t]: 0 }, triggerPaused: { ...s.triggerPaused, [t]: now + TRIGGER_PAUSE_MS } }
      : { ...s, triggerNotNows: { ...s.triggerNotNows, [t]: n } };
  }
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
      triggers: pruneTriggers(numMap(v.triggers), now),
      triggerNotNows: pickTriggers(numMap(v.triggerNotNows)),
      triggerPaused: pickTriggers(numMap(v.triggerPaused)),
      ...(v.gifts ? { gifts: numMap(v.gifts) } : {}),
    };
  } catch {
    return freshState(now);
  }
}

const MAX_GAP = Math.max(...Object.values(TRIGGER_GAP_MS));
/** Drop trigger records older than the longest gap: they no longer decide anything. */
function pruneTriggers(m: Record<string, number>, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(m)) if (now - v < MAX_GAP && k.length < 200) out[k] = v;
  return out;
}
function numMap(x: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  return out;
}
function pickTriggers(m: Record<string, number>): Partial<Record<ProTrigger, number>> {
  const out: Partial<Record<ProTrigger, number>> = {};
  for (const t of PRO_TRIGGERS) if (t in m) out[t] = m[t];
  return out;
}
