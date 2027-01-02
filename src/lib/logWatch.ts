"use client";
/** Notes the days you log something (WCW-223), as you do it. */
import { isoFromMs, todayISO } from "./dates";
import { daysFound, logsSomething } from "./domain/logStreak";
import { addLogDays, adoptLogDays, justLogged, logStore } from "./logDays";
import { adoptLow } from "./lowDay";
import { ME, onLocalChange, type State } from "./store";

/** Whose streak it is: the signed-in account's, or this device's own. */
export const logOwner = (s: Pick<State, "cloud"> | null): string => s?.cloud?.userId ?? "";

let filling = 0;
/** For what the app puts in by itself, such as a rota that keeps going: that isn't you logging. */
export function unlogged<T>(fn: () => T): T {
  filling++;
  try { return fn(); } finally { filling--; }
}

let wired = false;
export function wireLog() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  onLocalChange((prev, next) => {
    if (filling || !logsSomething(prev, next)) return;
    const who = logOwner(next), today = todayISO();
    if (logStore(who).days.includes(today)) return;
    justLogged(today);
    addLogDays(who, [today], today);
  });
}

/** The days the planner itself can tell: earlier ones, and what you did on another device. */
export function findLogDays(s: State) {
  const who = logOwner(s);
  adoptLogDays(who, todayISO());
  adoptLow(who, Date.now());
  addLogDays(who, daysFound(s, ME, isoFromMs), todayISO());
}
