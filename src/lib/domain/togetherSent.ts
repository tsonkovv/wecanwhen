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
  /** when it was shared, or copied (ms) */
  at: number;
  /** only copied so far: whether it was pasted anywhere, this phone can't know (WCW-248) */
  copied?: true;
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

/** How a link left this phone: through the share sheet, or only onto the clipboard. */
export type Went = "shared" | "copied";

/**
 * Remember a link that was just shared or copied. Re-sharing the same link keeps its first time,
 * except that a copied one counts as sent from its first share on; a sent one that is copied stays sent.
 */
export function rememberSent(list: SentLink[], t: Together, code: string, now: number, how: Went = "shared"): SentLink[] {
  const key = linkKey(t);
  const old = list.find((s) => s.key === key);
  const { copied, ...rest } = old ?? { code, key, at: now, until: lastDay(t), copied: true as const };
  const entry: SentLink = { ...rest, ...(copied && how === "shared" ? { at: now } : {}), ...(copied && how === "copied" ? { copied } : {}), code: old?.answeredAt && t.people.length < 2 ? old.code : code, until: lastDay(t) };
  return [entry, ...list.filter((s) => s.key !== key)].slice(0, MAX_KEPT);
}

/**
 * Opening a link with someone else's answer in it settles the wait for that link. The answers are only
 * in the link that came back, so "See our overlap" opens that one, not the one that went out (WCW-248).
 */
export function markAnswered(list: SentLink[], t: Together, code: string, now: number): SentLink[] {
  if (t.people.length < 2) return list;
  const key = linkKey(t);
  return list.map((s) => (s.key === key ? { ...s, code, answeredAt: s.answeredAt ?? now } : s));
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

/** Days left from `today` to `until` (both "YYYY-MM-DD"); 0 on the last day. */
export function daysLeft(today: string, until: string): number {
  const ms = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((ms(until) - ms(today)) / 86_400_000);
}

/** A link this far from its end offers "Keep it going another week". */
export const EXTEND_WHEN_DAYS_LEFT = 2;

export type LinkStatus = { link: SentLink; state: "waiting" | "answered"; nudge: boolean; hours: number; daysLeft: number; canExtend: boolean };

/**
 * P0-1 creator status card: the newest link this phone sent that still runs, waiting or
 * answered, how long ago it went, and how long it still works.
 */
export function statusOf(list: SentLink[], now: number, today: string): LinkStatus | null {
  const link = prune(list, today).sort((a, b) => b.at - a.at)[0];
  if (!link) return null;
  const age = Math.max(0, now - link.at);
  const left = daysLeft(today, link.until);
  return {
    link,
    state: link.answeredAt ? "answered" : "waiting",
    nudge: !link.answeredAt && age >= NUDGE_AFTER_MS,
    hours: Math.floor(age / 3_600_000),
    daysLeft: left,
    canExtend: left <= EXTEND_WHEN_DAYS_LEFT,
  };
}

/**
 * Time to answer, in aggregate buckets (P0-1). Only the bucket is counted: never the
 * time itself, a name or the link.
 */
export type AnswerBucket = "answer_fast" | "answer_under_30s" | "answer_under_60s" | "answer_slow";
export function answerBucket(ms: number): AnswerBucket {
  return ms < 10_000 ? "answer_fast" : ms < 30_000 ? "answer_under_30s" : ms < 60_000 ? "answer_under_60s" : "answer_slow";
}
