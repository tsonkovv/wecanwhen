"use client";
/**
 * Calendar import v1 (WCW-198): which busy entries came from which import, on this
 * device only. A record holds the source type (ics / csv), when, the window, the ids of
 * the entries it added and the one-way dedupe hashes: never a title, a file name, a
 * calendar name or any event content. The entries themselves are ordinary busy times
 * and sync like any other; deleting an import deletes them for real.
 */
import { useSyncExternalStore } from "react";
import type { ImportSource } from "./domain/calendarImport";

export interface ImportRecord {
  id: string;
  source: ImportSource;
  at: number;
  weeks: number;
  entryIds: string[];
  hashes: string[];
}

const KEY = "wcw-imports";
/** Set by the setup's "I use a calendar app": Today asks first. */
export const HINT_KEY = "wcw-import-hint";
/** The Today card was closed. */
export const HIDDEN_KEY = "wcw-import-hidden";

const listeners = new Set<() => void>();
let cache: { raw: string | null; list: ImportRecord[] } = { raw: null, list: [] };
const EMPTY: ImportRecord[] = [];

function clean(x: unknown): ImportRecord[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((r): ImportRecord[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || (o.source !== "ics" && o.source !== "csv") || typeof o.at !== "number" || !Array.isArray(o.entryIds)) return [];
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);
    return [{ id: o.id, source: o.source, at: o.at, weeks: typeof o.weeks === "number" ? o.weeks : 0, entryIds: strings(o.entryIds), hashes: strings(o.hashes) }];
  });
}

export function getImports(): ImportRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, list: raw ? clean(JSON.parse(raw)) : [] };
  } catch {
    return EMPTY;
  }
  return cache.list;
}

function save(list: ImportRecord[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

export const addImport = (r: ImportRecord) => save([...getImports(), r]);
export const removeImports = (ids: string[]) => save(getImports().filter((r) => !ids.includes(r.id)));

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const useImports = () => useSyncExternalStore(subscribe, getImports, () => EMPTY);

export function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
export function setFlag(key: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {}
  listeners.forEach((l) => l());
}
export const useFlag = (key: string) => useSyncExternalStore(subscribe, () => readFlag(key), () => false);
