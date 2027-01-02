"use client";
/**
 * The days you logged something and the stamps that came with them (WCW-223): on this device only,
 * per account, never synced or sent. They stay through a sign-out, so signing in again brings your
 * streak back; "Delete all data on this device" and deleting your account clear them
 * (actions.resetAll). The rules are in ./domain/logStreak.ts, what notes a day in ./logWatch.ts.
 */
import { useSyncExternalStore } from "react";
import { lowDays, useLowDays } from "./lowDay";
import { logStreak, mergeDays, readLogStore, REWARDS, type LogStore, type LogStreak, type Reward } from "./domain/logStreak";

const KEY = "wcw-log-v1";
const EVT = "wcw-log";
/** By account id; "" is the planner kept on this device without one. */
type All = Record<string, LogStore>;

const EMPTY = readLogStore(null);
let cacheRaw: string | null | undefined;
let cache: All = {};

function read(): All {
  if (typeof window === "undefined") return {};
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* blocked storage: no streak kept */ }
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      const v = raw ? JSON.parse(raw) : {};
      cache = v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([who, x]) => [who, readLogStore(JSON.stringify(x))])) : {};
    } catch { cache = {}; }
  }
  return cache;
}
function write(all: All) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return; /* full or blocked: the planner itself comes first */ }
  try { window.dispatchEvent(new Event(EVT)); } catch { /* no window events (tests) */ }
}

export const logStore = (who: string): LogStore => read()[who] ?? EMPTY;

/** Notes days, and with them your longest run and the stamps they earned. Nothing new writes nothing. */
export function addLogDays(who: string, days: readonly string[], today: string) {
  const have = logStore(who);
  const merged = mergeDays(have.days, days, today);
  if (merged === have.days) return;
  const { best, earned } = logStreak(merged, today, { ...have, rest: lowDays() });
  write({ ...read(), [who]: { ...have, days: merged, best, earned } });
}

let just = "";
/** Today was noted by something you did a moment ago. Whoever shows it takes it, so it is shown once. */
export const justLogged = (day: string) => { just = day; };
export function takeJustLogged(day: string): boolean {
  const is = just === day;
  if (is) just = "";
  return is;
}

/** Signing in with a planner made on this device takes it into the account (cloud/sync.ts), its streak too. */
export function adoptLogDays(who: string, today: string) {
  const { "": mine, ...rest } = read();
  if (!who || !mine) return;
  const theirs = rest[who] ?? EMPTY;
  const days = mergeDays(theirs.days, mine.days, today);
  const kept = { best: Math.max(theirs.best, mine.best), earned: { ...mine.earned, ...theirs.earned } };
  const { best, earned } = logStreak(days, today, { ...kept, rest: lowDays() });
  write({ ...rest, [who]: { days, best, earned, seen: [...new Set([...theirs.seen, ...mine.seen])] } });
}

/** You have looked at your stamps: none of them is new any more. */
export function looked(who: string) {
  const have = logStore(who);
  const seen = Object.keys(have.earned).map(Number);
  if (seen.some((n) => !have.seen.includes(n))) write({ ...read(), [who]: { ...have, seen } });
}

export function forgetLog() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
  try { window.dispatchEvent(new Event(EVT)); } catch { /* no window */ }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
};

/** Your streak as it stands, and the newest stamp you haven't looked at yet. */
export function useLogStreak(who: string, today: string): LogStreak & { fresh?: Reward } {
  const kept = useSyncExternalStore(subscribe, () => logStore(who), () => EMPTY);
  const st = logStreak(kept.days, today, { ...kept, rest: useLowDays() });
  return { ...st, fresh: [...REWARDS].reverse().find((r) => st.earned[r.at] && !kept.seen.includes(r.at)) };
}
