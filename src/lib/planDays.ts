/**
 * The days a shared plan has stood at, one per week (WCW-260): when it moves to another week, by me or by somebody else, the
 * week it left never counts against a streak. Ids and days only, on this device only, never synced or sent.
 */
import { isoFromMs, startOfWeek } from "./dates";
import { sameWeek, weeksAgo } from "./domain/kept";
import type { State } from "./store";

const KEY = "wcw-plan-days";
/** Weeks a plan is remembered after its last day: as long as the answers to "Did it happen?". */
const KEEP = 26;
/** By plan, the day it stands at now last. */
type Days = Record<string, string[]>;

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
function load(): Days {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).flatMap(([id, days]) => { const ok = Array.isArray(days) ? days.filter(isDay) : []; return ok.length ? [[id, ok]] : []; }));
  } catch { return {}; }
}

/** Notes where the shared plans stand. Those of earlier weeks are what they are. */
export function notePlanDays(s: Pick<State, "spaces" | "events">, today: string) {
  const was = load(), shared = new Set(s.spaces.filter((x) => x.kind !== "personal").map((x) => x.id)), from = startOfWeek(today);
  const now: Days = Object.fromEntries(Object.entries(was).filter(([, days]) => weeksAgo(days[days.length - 1], today) <= KEEP));
  for (const e of s.events) {
    const day = isoFromMs(e.start), days = now[e.id] ?? [];
    if (!shared.has(e.spaceId) || (day < from && !days.length) || days[days.length - 1] === day) continue;
    now[e.id] = [...days.filter((d) => !sameWeek(d, day)), day];
  }
  const raw = JSON.stringify(now);
  if (raw === JSON.stringify(was)) return;
  try { localStorage.setItem(KEY, raw); } catch { /* blocked storage: the week then counts as it did */ }
}
/** A day of every week that a plan has left. */
export const leftDays = (): string[] => Object.values(load()).flatMap((days) => days.slice(0, -1));
export function forgetPlanDays() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
