"use client";
/** Which clashes this person knows about already (roadmap A2, WCW-252). On this device only: free/busy doesn't say when it was added. */
import { useSyncExternalStore } from "react";
import { busyDuring } from "./plan";
import { busyKey } from "./rescue";
import { getState, type CalEvent } from "./store";

const KEY = "wcw-clash-seen";
const KEEP = 120;
const listeners = new Set<() => void>();
const NONE: ReadonlySet<string> = new Set();
let cache: { raw: string | null; seen: ReadonlySet<string> } = { raw: null, seen: NONE };

export function getSeen(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cache.raw) {
      const v: unknown = raw ? JSON.parse(raw) : [];
      cache = { raw, seen: new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []) };
    }
  } catch {
    return NONE;
  }
  return cache.seen;
}

/**
 * The busy hours a plan lies in now are known: it was saved over them, or it is kept as it is. Only new ones ask again.
 * `of`: only these people's. Whoever voted for the time of a poll knew their own day; the others' hours are still news.
 */
export function noteClash(ev: CalEvent, of?: string[]): void {
  if (ev.allDay) return;
  const keys = busyDuring(getState(), ev.spaceId, ev.start, ev.end, ev.rsvp).filter((b) => !of || of.includes(b.memberId)).map((b) => busyKey(ev, b));
  if (!keys.length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...keys, ...getSeen()])].slice(0, KEEP)));
  } catch {}
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const useSeen = () => useSyncExternalStore(subscribe, getSeen, () => NONE);
