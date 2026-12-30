/**
 * The low-battery day this phone knows about (WCW-260): what was made lighter today, so that one tap takes it back, and the
 * days themselves, so that no streak counts them against anybody. On this device only, never synced or sent.
 */
import { useSyncExternalStore } from "react";
import { addDays, atLocal, isoFromMs } from "./dates";
import { gentleDays, type KeptLog } from "./domain/kept";
import { LOW_BATTERY } from "./domain/lowBatteryFlag";
import { waitingDays } from "./domain/planAnswers";
import { TOGETHER_SCORE } from "./domain/scoreFlag";
import { loadPaused } from "./kept";
import type { LowDay } from "./lowBattery";
import { leftDays } from "./planDays";
import type { State } from "./store";

const KEY = "wcw-low-battery-v1", EVT = "wcw-low-battery";
/** As many days as the longest streak looks back. */
const KEEP = 400;
interface Kept {
  days: string[];
  /** Today's, and whose planner it was. */
  last?: LowDay & { who: string };
  /** Taken back while a yes could still be on its way: those plans, until it has come or their old time has begun. */
  back?: { who: string; plans: LowDay["plans"] };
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
const isBack = (v: unknown): v is NonNullable<Kept["back"]> => isRec(v) && typeof v.who === "string" && arePlans(v.plans);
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

const backOf = (who: string, plans: LowDay["plans"], now: number): Pick<Kept, "back"> => {
  const left = plans.filter((p) => p.was.start > now);
  return who && left.length ? { back: { who, plans: left } } : {};
};
export function noteLow(who: string, last: LowDay) {
  const { days, back } = read(), again = new Set(last.plans.map((p) => p.id));
  // Asked about once more: a yes to that is welcome, also one that was on its way before.
  const plans = back?.who === who ? back.plans.filter((p) => !again.has(p.id)) : [];
  write({ days: [...new Set([...days, last.day])].sort().slice(-KEEP), last: { ...last, who }, ...backOf(who, plans, last.at) });
}
/** Taken back: it was a day like any other. `late`: the plans a yes may still be on its way to. */
export function dropLow(now: number, late: LowDay["plans"]) {
  const { days, last, back } = read(), who = last?.who ?? back?.who ?? "";
  write({ days: days.filter((d) => d !== last?.day), ...backOf(who, [...(back?.who === who ? back.plans : []), ...late], now) });
}
/** This plan was moved on this phone: whatever comes now, it is where somebody wants it. */
export function forgetBack(planId: string) {
  const { back, ...rest } = read(), plans = back?.plans.filter((p) => p.id !== planId);
  if (back && plans!.length < back.plans.length) write(plans!.length ? { ...rest, back: { ...back, plans: plans! } } : rest);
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

/** Weeks the streak skips: those somebody paused, the gentle ones, also when somebody else moved the plan, and those a long plan still waits in for its answer. */
export function pausedDays(log: KeptLog, s: Pick<State, "events" | "spaces" | "activity">): string[] {
  if (!LOW_BATTERY && !TOGETHER_SCORE) return loadPaused();
  const shared = new Set(s.spaces.filter((x) => x.kind !== "personal").map((x) => x.id));
  const waiting = TOGETHER_SCORE ? waitingDays(s.events.filter((e) => shared.has(e.spaceId)), s.activity, Date.now(), isoFromMs) : [];
  return [...loadPaused(), ...gentleDays(log, [...lowDays(), ...leftDays(), ...waiting])];
}
