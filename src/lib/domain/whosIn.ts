/**
 * Who's in (WCW-052): each person in a space answers a plan with going, maybe or
 * can't. The answers decide who a cost from that plan is split between, so nobody
 * types the list twice. Pure, no framework imports.
 */
import { msg } from "../i18n/msg";
export type Answer = "going" | "maybe" | "no";
export const ANSWERS: Answer[] = ["going", "maybe", "no"];
export const ANSWER_LABEL: Record<Answer, string> = { going: msg("Going"), maybe: msg("Maybe"), no: msg("Can’t") };

export const isAnswer = (v: unknown): v is Answer => v === "going" || v === "maybe" || v === "no";

/** Sets or clears (answer null, or the same answer again) one person's answer. */
export function answer(rsvp: Record<string, Answer> | undefined, memberId: string, a: Answer | null): Record<string, Answer> | undefined {
  const next = { ...(rsvp ?? {}) };
  if (a === null || next[memberId] === a) delete next[memberId];
  else next[memberId] = a;
  return Object.keys(next).length ? next : undefined;
}

/** Counts answers from people still in the space. */
export function tally(rsvp: Record<string, Answer> | undefined, memberIds: string[]): Record<Answer, number> & { waiting: number } {
  const t = { going: 0, maybe: 0, no: 0, waiting: 0 };
  for (const id of memberIds) {
    const a = rsvp?.[id];
    if (a) t[a]++;
    else t.waiting++;
  }
  return t;
}

/** Who a cost from this plan is split between: the people going, in space order. Empty when nobody said going. */
export const goingIds = (rsvp: Record<string, Answer> | undefined, memberIds: string[]) => memberIds.filter((id) => rsvp?.[id] === "going");

/** "3 going · 1 maybe" for a list row; "" when nobody answered. */
export function summary(rsvp: Record<string, Answer> | undefined, memberIds: string[]): string {
  const t = tally(rsvp, memberIds);
  return [t.going && `${t.going} going`, t.maybe && `${t.maybe} maybe`, t.no && `${t.no} can’t`].filter(Boolean).join(" · ");
}
