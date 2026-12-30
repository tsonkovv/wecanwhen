/**
 * The low-battery day this phone knows about (WCW-260): what was made lighter today, so that one tap takes it back, and the
 * days themselves, so that no streak counts them against anybody. On this device only, never synced or sent.
 */
import { useSyncExternalStore } from "react";
import { addDays, atLocal } from "./dates";
import { gentleDays, type KeptLog } from "./domain/kept";
import { LOW_BATTERY } from "./domain/lowBatteryFlag";
import { loadPaused } from "./kept";
import type { LowDay } from "./lowBattery";
import { leftDays } from "./planDays";

const KEY = "wcw-low-battery-v1", EVT = "wcw-low-battery";
/** As many days as the longest streak looks back. */
const KEEP = 400;
interface Kept {
  days: string[];
  /** Today's, and whose planner it was. */
  last?: LowDay & { who: string };
  /** Taken back while a yes could still be on its way: the plans, until the account has answered once more. */
  back?: { who: string; at: number; plans: LowDay["plans"] };
}
const EMPTY: Kept = { days: [] };

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isHours = (v: unknown) => isRec(v) && typeof v.start === "number" && typeof v.end === "number";
const arePlans = (v: unknown): v is LowDay["plans"] => Array.isArray(v) && v.every((p) => isRec(p) && typeof p.id === "string" && (p.ask === undefined || typeof p.ask === "string") && isHours(p.was) && isHours(p.to));
/** Damaged or from another release: then there is nothing to take back, rather than something half. */
function isLast(v: unknown): v is NonNullable<Kept["last"]> {
  if (!isRec(v) || !isDay(v.day) || typeof v.at !== "number" || typeof v.who !== "string") return false;
  const { tasks, plans, rest, sleep } = v;
  return Array.isArray(tasks) && tasks.every((t) => isRec(t) && typeof t.id === "string" && isDay(t.from) && isDay(t.to) && (t.who === undefined || typeof t.who === "string"))
    && arePlans(plans)
    && Array.isArray(rest) && rest.every((x) => typeof x === "string") && (sleep === undefined || isHours(sleep));
}
const isBack = (v: unknown): v is NonNullable<Kept["back"]> => isRec(v) && typeof v.who === "string" && typeof v.at === "number" && arePlans(v.plans);
export function parseLow(raw: string | null): Kept {
  try {
    const v: unknown = JSON.parse(raw ?? "null");
    if (!isRec(v)) return EMPTY;
    return { days: Array.isArray(v.days) ? v.days.filter(isDay) : [], ...(isLast(v.last) ? { last: v.last } : {}), ...(isBack(v.back) ? { back: v.back } : {}) };
  } catch { return EMPTY; }
}

let rawWas: string | null | undefined, was: Kept = EMPTY;
function read(): Kept {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* blocked storage: nothing kept */ }
  if (raw !== rawWas) { rawWas = raw; was = parseLow(raw); }
  return was;
}
function write(v: Kept) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* it still was done, only Undo is gone with the screen */ }
  try { window.dispatchEvent(new Event(EVT)); } catch { /* no window (tests) */ }
}

export function noteLow(who: string, last: LowDay) {
  write({ days: [...new Set([...read().days, last.day])].sort().slice(-KEEP), last: { ...last, who } });
}
/** Taken back: it was a day like any other. */
export function dropLow(now: number) {
  const { days, last } = read(), plans = last?.who ? last.plans.filter((p) => p.ask) : [];
  write({ days: days.filter((d) => d !== last?.day), ...(last && plans.length ? { back: { who: last.who, at: now, plans } } : {}) });
}
export function forgetBack() {
  const { back, ...rest } = read();
  if (back) write(rest);
}
/** Whoever signs in on this phone takes along what it made lighter before; once that night is over nothing can go back. */
export function adoptLow(who: string, now: number) {
  const { last, ...rest } = read();
  if (!last || (stillLow(last, now) && (last.who || !who))) return;
  write(stillLow(last, now) ? { ...rest, last: { ...last, who } } : rest);
}
export function forgetLow() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
  try { window.dispatchEvent(new Event(EVT)); } catch { /* no window */ }
}

/** The night belongs to its evening: it stands until five in the morning. */
export const stillLow = (last: LowDay, now: number) => now >= atLocal(last.day, "00:00") && now < atLocal(addDays(last.day, 1), "05:00");

const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
};
const useKept = () => useSyncExternalStore(subscribe, read, () => EMPTY);
export function useLowDay(who: string, now: number): LowDay | undefined {
  const { last } = useKept();
  return last && last.who === who && stillLow(last, now) ? last : undefined;
}
export function useBack(who: string) {
  const { back } = useKept();
  return back && back.who === who ? back : undefined;
}
export const lowDays = (): string[] => (LOW_BATTERY ? read().days : EMPTY.days);
export const useLowDays = (): string[] => { const { days } = useKept(); return LOW_BATTERY ? days : EMPTY.days; };

/** Weeks the streak skips: those somebody paused, and the gentle ones, also when somebody else moved the plan. */
export const pausedDays = (log: KeptLog): string[] => (LOW_BATTERY ? [...loadPaused(), ...gentleDays(log, [...lowDays(), ...leftDays()])] : loadPaused());
