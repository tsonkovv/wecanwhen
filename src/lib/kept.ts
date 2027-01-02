/** Device store for "Did it happen?" answers (WCW-159). Never synced. */
import { readLog, readPaused, sameWeek, trimLog, type KeptAnswer, type KeptLog } from "./domain/kept";
import { todayISO } from "./dates";
import { PLAN_DAYS } from "./planDays";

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
const elsewhere = (e: StorageEvent) => { if (e.key === PAUSE || e.key === null) turned(); };
/** For a card that shows whether a week is paused: another card may pause it, or the app in another window. */
export const watchPause = (w: () => void) => {
  if (!watchers.size) window.addEventListener("storage", elsewhere);
  watchers.add(w);
  return () => { watchers.delete(w); if (!watchers.size) window.removeEventListener("storage", elsewhere); };
};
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
  for (const k of [KEY, SKIP, PAUSE, SEEN, ASIDE]) try { localStorage.removeItem(k); } catch {}
}

/** By account, what this phone noted for somebody who has signed out: their answers, pauses and where their plans stood. */
const ASIDE = "wcw-kept-of";
const THEIRS = [KEY, SKIP, PAUSE, PLAN_DAYS];
/** Of ./lowDay.ts only its days are somebody's weeks; what can still be taken back there knows itself whose it is. */
const LOW = "wcw-low-battery-v1";
const lowOf = (v: unknown) => { const r = isRec(v) ? v : {}; return { rest: r, days: Array.isArray(r.days) ? r.days : [] }; };
type Aside = Record<string, Record<string, unknown>>;
const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const parse = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const asides = (): Aside => { const v = parse(ASIDE); return isRec(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, Record<string, unknown>] => isRec(e[1]))) : {}; };
/** Signed out: the next person on this phone doesn't get this one's weeks in a row or paused week (WCW-261). They wait. */
export function setAsideKept(who: string) {
  const { rest, days } = lowOf(parse(LOW));
  const mine = Object.fromEntries([...THEIRS.map((k) => [k, parse(k)] as const), [LOW, days.length ? days : null] as const].filter(([, v]) => v !== null));
  try {
    if (Object.keys(mine).length) localStorage.setItem(ASIDE, JSON.stringify({ ...asides(), [who]: mine }));
    for (const k of [...THEIRS, SEEN]) localStorage.removeItem(k);
    if (days.length) localStorage.setItem(LOW, JSON.stringify({ ...rest, days: [] }));
  } catch { /* blocked storage: nothing was kept either */ }
  turned();
}
/** Signed in: what waited comes back, beside what was noted here meanwhile. */
export function bringBackKept(who: string) {
  const { [who]: was, ...rest } = asides();
  if (!was) return;
  try {
    for (const k of THEIRS) {
      const now = parse(k), then = was[k];
      if (Array.isArray(then)) localStorage.setItem(k, JSON.stringify([...then, ...(Array.isArray(now) ? now.filter((x) => !then.includes(x)) : [])]));
      else if (isRec(then)) localStorage.setItem(k, JSON.stringify({ ...then, ...(isRec(now) ? now : {}) }));
    }
    const then = was[LOW], now = lowOf(parse(LOW));
    if (Array.isArray(then)) localStorage.setItem(LOW, JSON.stringify({ ...now.rest, days: [...new Set([...then, ...now.days])].sort() }));
    localStorage.setItem(ASIDE, JSON.stringify(rest));
  } catch { /* they stay where they are */ }
  turned();
}
