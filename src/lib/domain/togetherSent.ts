/**
 * Free Together partner loop (WCW-157): the links this device sent and is still
 * waiting on. Kept on the sender's own device only (the link already holds the
 * same week and name), so /t can say "no answer yet" after a day and offer a
 * resend, and stop asking once an answer comes back or the week is over.
 * No framework imports.
 */
import type { Together } from "./together";
import { MAX_PEOPLE, daysOf, decodeTogether, encodeTogether } from "./together";

export interface SentLink {
  /** the link's #fragment, so a resend sends exactly the same link */
  code: string;
  /** what the sender put in it (linkKey): an answered link keeps that, so it matches */
  key: string;
  /** other versions of the same link, before and after "Edit times" (WCW-251) */
  also?: string[];
  /** when it was shared, or copied (ms) */
  at: number;
  /** only copied so far: whether it was pasted anywhere, this phone can't know (WCW-248) */
  copied?: true;
  /** last day the link asks about, "YYYY-MM-DD" */
  until: string;
  /** set once the sender has seen an answer */
  answeredAt?: number;
  /** every answer that was opened here, the one that came last first: in a group each of them is a link of its own (WCW-263) */
  answers?: string[];
}

export const NUDGE_AFTER_MS = 24 * 60 * 60 * 1000;
const MAX_KEPT = 5;

/** The key up to WCW-251: every link one person made on a day had the same one. */
const oldKey = (t: Pick<Together, "week" | "span" | "people">) => [t.week, t.span ?? "week", (t.people[0]?.name ?? "").toLowerCase()].join("|");

/**
 * Same days, same sender with the same times and ideas = the same link, whatever was added since: the link
 * as it went out. Two links made on one day for two people are two (WCW-251). An idea somebody adds later
 * is one the sender didn't vote for, so it isn't part of it.
 */
export function linkKey(t: Pick<Together, "week" | "span" | "people" | "ideas">): string {
  const p = t.people[0];
  if (!p) return oldKey(t);
  return encodeTogether({ v: 1, week: t.week, span: t.span, people: [{ name: p.name.toLowerCase(), free: p.free }], ideas: (t.ideas ?? []).filter((_, i) => p.votes?.[i]) });
}

const byKey = (list: SentLink[], key: string) => list.find((s) => s.key === key) ?? list.find((s) => s.also?.includes(key));
/** What this phone kept about sending this link, or another version of it. */
export const entryOf = (list: SentLink[], t: Together) => byKey(list, linkKey(t));
/** `key` goes with this entry too. */
const withKey = (s: SentLink, key: string) => ({ ...s, also: [key, ...(s.also ?? [])].filter((k, i, all) => k !== s.key && all.indexOf(k) === i).slice(0, MAX_KEPT) });

/**
 * "Edit times" made `to` out of `from`: one link, corrected. The entry stays what it was until the new
 * version is sent and takes its place, and an answer to either of them is an answer to it (WCW-251).
 */
export function sameLink(list: SentLink[], from: Together, to: Together): SentLink[] {
  const s = entryOf(list, from);
  return s ? list.map((x) => (x === s ? withKey(x, linkKey(to)) : x)) : list;
}

export const lastDay = (t: Pick<Together, "week" | "span">) => daysOf(t).slice(-1)[0];

/** How a link left this phone: through the share sheet, or only onto the clipboard. */
export type Went = "shared" | "copied";

/**
 * Remember a link that was just shared or copied. Re-sharing the same link keeps its first time,
 * except that a copied one counts as sent from its first share on; a sent one that is copied stays sent.
 * A corrected one replaces the version before it and starts its own time (WCW-251).
 */
export function rememberSent(list: SentLink[], t: Together, code: string, now: number, how: Went = "shared"): SentLink[] {
  const key = linkKey(t);
  const found = byKey(list, key);
  const old = found?.key === key ? found : undefined;
  const { copied, ...rest } = old ?? { ...(found ? withKey({ ...found, key }, found.key) : { key }), code, at: now, until: lastDay(t), copied: true as const, answeredAt: undefined };
  const entry: SentLink = { ...rest, ...(copied && how === "shared" ? { at: now } : {}), ...(copied && how === "copied" ? { copied } : {}), code: old?.answeredAt && t.people.length < 2 ? old.code : code, until: lastDay(t) };
  return [entry, ...list.filter((s) => s !== found)].slice(0, MAX_KEPT);
}

/**
 * Opening a link with someone else's answer in it settles the wait for that link. The answers are only
 * in the link that came back, so "See our overlap" opens that one, not the one that went out (WCW-248).
 */
export function markAnswered(list: SentLink[], t: Together, code: string, now: number): SentLink[] {
  if (t.people.length < 2) return list;
  // What the live version kept knows only the day and the name, so an answer to any of that day's links is its answer.
  const hit = entryOf(list, t) ?? list.find((s) => s.also?.includes(oldKey(t)));
  const key = linkKey(t);
  // What the version before WCW-263 kept of an answered link is its last answer.
  // One that is opened again keeps its place: whoever changed their times since has a newer one before it.
  const answers = (s: SentLink) => { const had = s.answers ?? (s.answeredAt ? [s.code] : []); return had.includes(code) ? had : [code, ...had].slice(0, 2 * MAX_PEOPLE); };
  return list.map((s) => (s === hit ? { ...(s.key === key ? s : withKey({ ...s, key }, s.key)), code, answeredAt: s.answeredAt ?? now, answers: answers(s) } : s));
}

/** Everybody whose answer to this link was opened here, whichever of them came last (WCW-263). Not who answered about other days than it has by now. */
export function whoAnswered(s: SentLink): string[] {
  const last = decodeTogether(s.code), days = last ? daysOf(last) : [];
  const names = [s.code, ...(s.answers ?? [])].flatMap((c) => { const t = decodeTogether(c); return t && days.every((d) => daysOf(t).includes(d)) ? t.people.slice(1).map((p) => p.name) : []; });
  return names.filter((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
}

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
      !!s && typeof s.code === "string" && typeof s.key === "string" && typeof s.at === "number" && typeof s.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.until) && (s.also === undefined || Array.isArray(s.also)) && (s.answers === undefined || (Array.isArray(s.answers) && s.answers.every((c: unknown) => typeof c === "string")))
    ).slice(0, MAX_KEPT).map((s) => {
      // Stored by the version before WCW-251: its link says which one it is.
      const t = decodeTogether(s.code);
      return t && s.key === oldKey(t) ? withKey({ ...s, key: linkKey(t) }, s.key) : s;
    });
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

export type LinkStatus = { link: SentLink; state: "waiting" | "answered"; nudge: boolean; hours: number; /** every time marked in it is over */ passed: boolean; until: string; daysLeft: number; canExtend: boolean };

/**
 * P0-1 creator status card: the newest link this phone sent that still runs, waiting or
 * answered, how long ago it went, and how long it still works. `still`: the last day with a marked
 * time ahead, null when there is none: whoever opens the link then finds only times that have passed,
 * so there is nothing to nudge about (WCW-251).
 */
export function statusOf(list: SentLink[], now: number, today: string, still: (s: SentLink) => string | null = (s) => s.until): LinkStatus | null {
  const open = prune(list, today).sort((a, b) => b.at - a.at);
  const link = open.find((s) => still(s)) ?? open[0];
  if (!link) return null;
  const age = Math.max(0, now - link.at);
  const until = still(link);
  return {
    link,
    state: link.answeredAt ? "answered" : "waiting",
    nudge: !!until && !link.answeredAt && age >= NUDGE_AFTER_MS,
    hours: Math.floor(age / 3_600_000),
    passed: !until,
    until: until ?? link.until,
    daysLeft: Math.max(0, daysLeft(today, until ?? link.until)),
    canExtend: !!until && daysLeft(today, link.until) <= EXTEND_WHEN_DAYS_LEFT,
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
