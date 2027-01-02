/**
 * Notification preference centre (WCW-203, Muse queue item 12). Pure: no React, no
 * storage, no network. The server's own rules are supabase/functions/_shared/notify.ts;
 * notifyCentre.test.ts keeps the shared lists in step.
 *
 *  - Follow my sleep: after a night shift the next RECOVERY_MS are quiet. The app turns the
 *    person's own busy times into quiet stretches per local day for the next two weeks
 *    and saves only those (start and end clock times, no shift names or other people).
 *  - At most N a day: 1, 2, 3 or 5 (the server never sends more than 5).
 *  - One-tap mute and per-type counts: a notification's link carries `wcwn=plans,polls`.
 */
import { recoveryAfter, type HourOf } from "./recovery";
import type { AvailabilityInterval } from "./availability";

export type NotifyType = "plans" | "polls" | "whos_in" | "tasks" | "groceries" | "together" | "reminders";
export const NOTIFY_TYPES: readonly NotifyType[] = ["plans", "polls", "whos_in", "tasks", "groceries", "together", "reminders"];
export const isNotifyType = (v: unknown): v is NotifyType => typeof v === "string" && (NOTIFY_TYPES as readonly string[]).includes(v);

/** Same switch as SLEEP_AWARE_FREE on the server: Follow my sleep without Pro. */
export const SLEEP_AWARE_FREE = true; // Plamen 2026-12-20 20:15 UTC (card): Follow my sleep for everyone
export const MAX_PER_DAY_OPTIONS = [1, 2, 3, 5] as const;
export const DAILY_CAP = 5;
/** How far ahead quiet stretches are saved. Past that the usual quiet hours apply. */
export const SLEEP_DAYS = 14;

export type QuietDays = Record<string, [string, string][]>;

export interface Clock {
  hourOf: HourOf;
  /** Local date (YYYY-MM-DD) of an instant. */
  dayOf: (ms: number) => string;
  /** Local "HH:MM" of an instant. */
  hhmmOf: (ms: number) => string;
  /** Instant of local midnight starting the day after `iso`. */
  nextMidnight: (ms: number) => number;
}

/**
 * Quiet stretches after each night shift, from `from` for `days` days, split at local
 * midnight. A stretch that ends at midnight ends at "24:00".
 */
export function sleepQuietDays(intervals: AvailabilityInterval[], clock: Clock, from: number, days = SLEEP_DAYS): QuietDays {
  const until = from + days * 86_400_000;
  const out: QuietDays = {};
  for (const r of recoveryAfter(intervals, clock.hourOf)) {
    let a = Math.max(r.start, from);
    const b = Math.min(r.end, until);
    while (a < b) {
      const cut = Math.min(b, clock.nextMidnight(a));
      const day = clock.dayOf(a);
      const end = cut === clock.nextMidnight(a) ? "24:00" : clock.hhmmOf(cut);
      (out[day] ??= []).push([clock.hhmmOf(a), end]);
      a = cut;
    }
  }
  for (const k of Object.keys(out)) out[k] = merge(out[k]);
  return out;
}

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
function merge(list: [string, string][]): [string, string][] {
  const sorted = [...list].sort((x, y) => mins(x[0]) - mins(y[0]));
  const out: [string, string][] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && mins(w[0]) <= mins(last[1])) { if (mins(w[1]) > mins(last[1])) last[1] = w[1]; }
    else out.push([w[0], w[1]]);
  }
  return out;
}

/** The next quiet stretch to show on the page ("Tomorrow 08:00–15:00"), or null. */
export function nextSleep(q: QuietDays, today: string, nowHHMM: string): { day: string; from: string; to: string } | null {
  for (const day of Object.keys(q).sort()) {
    if (day < today) continue;
    for (const [from, to] of q[day]) if (day > today || mins(to === "24:00" ? "23:59" : to) > mins(nowHHMM)) return { day, from, to };
  }
  return null;
}

/** Same content, any key order: saves only when something changed. */
export function sameQuiet(a: QuietDays | null | undefined, b: QuietDays): boolean {
  const ka = Object.keys(a ?? {}).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && JSON.stringify(a![k]) === JSON.stringify(b[k]));
}

/** Reads `wcwn=plans,polls` from a notification's link. Unknown types are ignored. */
export function openTypes(search: string): NotifyType[] {
  const v = new URLSearchParams(search).get("wcwn");
  return v ? [...new Set(v.split(",").filter(isNotifyType))] : [];
}

/** The link without the `wcwn` tag (the address bar shouldn't keep it). */
export function withoutTag(path: string, search: string, hash: string): string {
  const p = new URLSearchParams(search);
  p.delete("wcwn");
  const q = p.toString();
  return `${path}${q ? `?${q}` : ""}${hash}`;
}

/** An open turns into an action when the person does the thing (a plan, vote, answer, to-do) within this long. */
export const ACTION_WINDOW_MS = 15 * 60_000;
export function actionDue(opened: { types: NotifyType[]; at: number } | null, now: number): NotifyType[] {
  return opened && now - opened.at >= 0 && now - opened.at <= ACTION_WINDOW_MS ? opened.types : [];
}
