/**
 * Free Together partner loop (WCW-157): the links this device sent and is still
 * waiting on. Kept on the sender's own device only (the link already holds the
 * same week and name), so /t can say "no answer yet" after a day and offer a
 * resend, and stop asking once an answer comes back or the week is over.
 * No framework imports.
 */
import type { Together } from "./together";
import { daysOf } from "./together";

export interface SentLink {
  /** the link's #fragment, so a resend sends exactly the same link */
  code: string;
  /** first day, span and sender: an answered link keeps these, so it matches */
  key: string;
  /** when it was shared (ms) */
  at: number;
  /** last day the link asks about, "YYYY-MM-DD" */
  until: string;
  /** set once the sender has seen an answer */
  answeredAt?: number;
}

export const NUDGE_AFTER_MS = 24 * 60 * 60 * 1000;
const MAX_KEPT = 5;

/** Same sender, same first day, same span = same conversation, whatever was added since. */
export function linkKey(t: Pick<Together, "week" | "span" | "people">): string {
  return [t.week, t.span ?? "week", (t.people[0]?.name ?? "").toLowerCase()].join("|");
}

export const lastDay = (t: Pick<Together, "week" | "span">) => daysOf(t).slice(-1)[0];

/** Remember a link that was just shared. Re-sharing the same link keeps its first time. */
export function rememberSent(list: SentLink[], t: Together, code: string, now: number): SentLink[] {
  const key = linkKey(t);
  const old = list.find((s) => s.key === key);
  const entry: SentLink = old ? { ...old, code } : { code, key, at: now, until: lastDay(t) };
  return [entry, ...list.filter((s) => s.key !== key)].slice(0, MAX_KEPT);
}

/** Opening a link with someone else's answer in it settles the wait for that link. */
export function markAnswered(list: SentLink[], t: Together, now: number): SentLink[] {
  if (t.people.length < 2) return list;
  const key = linkKey(t);
  return list.map((s) => (s.key === key && !s.answeredAt ? { ...s, answeredAt: now } : s));
}

export const forget = (list: SentLink[], key: string) => list.filter((s) => s.key !== key);

/** Drops links whose days are all over. */
export const prune = (list: SentLink[], today: string) => list.filter((s) => today <= s.until);

export type Waiting = { link: SentLink; nudge: boolean; hours: number };

/** The newest link still waiting on an answer, and whether it's time to nudge (24 h). */
export function waitingOn(list: SentLink[], now: number, today: string): Waiting | null {
  const open = prune(list, today).filter((s) => !s.answeredAt).sort((a, b) => b.at - a.at);
  const link = open[0];
  if (!link) return null;
  const age = Math.max(0, now - link.at);
  return { link, nudge: age >= NUDGE_AFTER_MS, hours: Math.floor(age / 3_600_000) };
}

/** Parses what was stored, dropping anything malformed. */
export function readSent(raw: string | null): SentLink[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((s): s is SentLink =>
      !!s && typeof s.code === "string" && typeof s.key === "string" && typeof s.at === "number" && typeof s.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.until)
    ).slice(0, MAX_KEPT);
  } catch {
    return [];
  }
}
