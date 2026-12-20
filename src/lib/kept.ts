/** Device store for "Did it happen?" answers (WCW-159). Never synced. */
import { readLog, readPaused, sameWeek, trimLog, type KeptAnswer, type KeptLog } from "@/lib/domain/kept";
import { todayISO } from "@/lib/dates";

const KEY = "wcw-kept";
const SKIP = "wcw-kept-skip";

export function loadKept(): KeptLog {
  try { return readLog(localStorage.getItem(KEY)); } catch { return {}; }
}
export function saveKept(id: string, a: KeptAnswer, day: string): KeptLog {
  const next = trimLog({ ...loadKept(), [id]: { a, day } }, todayISO());
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  return next;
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
export function pauseWeek(day: string): string[] {
  const list = loadPaused();
  const next = list.some((d) => sameWeek(d, day)) ? list : [...list, day];
  try { localStorage.setItem(PAUSE, JSON.stringify(next)); } catch {}
  return next;
}
export const isPaused = (day: string) => loadPaused().some((d) => sameWeek(d, day));
