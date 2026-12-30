/** Device store for "Did it happen?" answers (WCW-159). Never synced. */
import { readLog, readPaused, sameWeek, trimLog, type KeptAnswer, type KeptLog } from "./domain/kept";
import { todayISO } from "./dates";

const KEY = "wcw-kept";
const SKIP = "wcw-kept-skip";
/** The number of the week somebody saw last on this phone (./weekTogether.ts). */
export const SEEN = "wcw-score-seen";

export function loadKept(): KeptLog {
  try { return readLog(localStorage.getItem(KEY)); } catch { return {}; }
}
export function saveKept(id: string, a: KeptAnswer, day: string): KeptLog {
  const next = trimLog({ ...loadKept(), [id]: { a, day } }, todayISO());
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  return next;
}
/** Nothing is said about this plan on this phone any more. */
export function dropKept(id: string) {
  const { [id]: was, ...rest } = loadKept();
  if (was) try { localStorage.setItem(KEY, JSON.stringify(rest)); } catch {}
}
export function loadSkipped(): string[] {
  try { const v = JSON.parse(localStorage.getItem(SKIP) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(-50) : []; } catch { return []; }
}
export function skip(id: string) {
  try { localStorage.setItem(SKIP, JSON.stringify([...loadSkipped(), id].slice(-50))); } catch {}
}

const PAUSE = "wcw-streak-pause";
/** Weeks paused from the streak (roadmap C2): skipped, never breaking it. Device only. */
export function loadPaused(): string[] {
  try { return readPaused(localStorage.getItem(PAUSE), todayISO()); } catch { return []; }
}
const watchers = new Set<() => void>();
let turn = 0;
const turned = () => { turn++; watchers.forEach((w) => w()); };
/** For a card that shows whether a week is paused: another card may pause it. */
export const watchPause = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const pauseTurn = () => turn;
export function pauseWeek(day: string): string[] {
  const list = loadPaused();
  const next = list.some((d) => sameWeek(d, day)) ? list : [...list, day];
  try { localStorage.setItem(PAUSE, JSON.stringify(next)); } catch {}
  turned();
  return next;
}
/** The week goes on after all (WCW-261). */
export function resumeWeek(day: string): string[] {
  const next = loadPaused().filter((d) => !sameWeek(d, day));
  try { localStorage.setItem(PAUSE, JSON.stringify(next)); } catch {}
  turned();
  return next;
}
export const isPaused = (day: string) => loadPaused().some((d) => sameWeek(d, day));
/** Starting over: whoever uses this phone next has weeks of their own. */
export function forgetKept() {
  for (const k of [KEY, SKIP, PAUSE, SEEN]) try { localStorage.removeItem(k); } catch {}
}
