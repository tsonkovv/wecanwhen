/**
 * Asks (Wave 1, slice 1): somebody adds something and asks the others about it, and each of them answers with one tap:
 * yes, change or no. An ask points at what it is about and never holds a copy of it, so there is nothing to keep in step.
 *
 * Where an answer lives: a plan's yes and no are its "who's in" answers, a poll's yes is a vote; the rest is on the ask.
 * An ask with a time of its own (`start`, `end`) offers a plan another time. The plan moves only when the person who
 * asked first says yes to that; with nobody like that, when everybody asked has said yes (WCW-260). Everybody answers for
 * themselves alone (WCW-256).
 *
 * Pure: no framework, no clock of its own (pass `now`).
 */
import { canAnswer, type PersonLike } from "./people";
import type { Answer } from "./whosIn";

/** The person holding this phone, as in the store and in sync. */
const ME = "me";
export type AskKind = "event" | "task" | "shopping" | "poll" | "expense";
export const ASK_KINDS: readonly AskKind[] = ["event", "task", "shopping", "poll", "expense"];
export type AskAnswer = "yes" | "change" | "no";
export const ASK_ANSWERS: readonly AskAnswer[] = ["yes", "change", "no"];
/** A low-battery day: "Alex has a low battery today". */
export type AskWhy = "low_battery";
export const isAskWhy = (v: unknown): v is AskWhy => v === "low_battery";
export const isAskAnswer = (v: unknown): v is AskAnswer => v === "yes" || v === "change" || v === "no";

export interface Ask {
  id: string;
  spaceId: string;
  kind: AskKind;
  /** What it is about: one id, or several for things to buy. */
  items: string[];
  /** Who asks: a member id. */
  by: string;
  at: number;
  /** Another time for a plan. */
  start?: number;
  end?: number;
  /** Why, when whoever asks wants it said (WCW-260): one fixed word, never their own. */
  why?: AskWhy;
  /** Member id → answer. For a plan and a poll only what they can't hold themselves. */
  answers?: Record<string, AskAnswer>;
}

/* What is read of the planner; the store's own types fit. */
interface EventLike { id: string; spaceId: string; title: string; start: number; end: number; allDay: boolean; rsvp?: Record<string, Answer> }
interface TaskLike { id: string; spaceId: string; title: string; due?: string; assignee?: string; done: boolean; private?: boolean }
interface ShopLike { id: string; spaceId: string; title: string; qty?: string; done: boolean }
interface PollLike { id: string; spaceId: string; question: string; deadline?: string; confirmedOptionId?: string; options: { id: string; label: string; votes: string[] }[] }
interface CostLike { id: string; spaceId: string; title: string; paidBy: string; currency: string; totalMinor: number; date: string; shares: { memberId: string; amountMinor: number }[] }
export interface AskState {
  spaces: readonly { id: string; kind: string; members: readonly PersonLike[] }[];
  events: readonly EventLike[];
  tasks: readonly TaskLike[];
  shopping: readonly ShopLike[];
  polls: readonly PollLike[];
  expenses: readonly CostLike[];
  asks: readonly Ask[];
}

/** An ask nobody answered is no longer shown after this; so is one that was answered, a little sooner. */
export const ASK_DAYS = 14;
const DAY = 86_400_000;

export type Said = AskAnswer | "maybe";
export interface AskView {
  ask: Ask;
  /** Their name for it: the plan's, the to-do's, the poll's question. Several things to buy: each of them. */
  titles: string[];
  /** Who the ask is for. */
  asked: string[];
  said: Record<string, Said>;
  /** Asked, and still quiet. Empty once one person's yes settles it (somebody does it, somebody gets it). */
  waiting: string[];
  /** Nothing to answer any more: it is over, done, or gone. */
  over: boolean;
  /** When it is about, to put the soonest first. */
  when?: number;
}

const byId = <T extends { id: string }>(xs: readonly T[], id: string) => xs.find((x) => x.id === id);
/** The ask a plan began with: whoever asked first decides about another time. */
const firstAsk = (s: Pick<AskState, "asks">, eventId: string) => s.asks.filter((a) => a.kind === "event" && a.items[0] === eventId && !a.start).sort((a, b) => a.at - b.at)[0];
/** Other times offered for a plan, newest first. */
export const offers = (s: AskState, eventId: string) => s.asks.filter((a) => a.kind === "event" && a.items[0] === eventId && !!a.start && !!a.end).sort((a, b) => b.at - a.at);
const isAt = (e: EventLike, a: Ask) => a.start === e.start && a.end === e.end;
/** Offered, and still a time the plan could move to: each person's newest, not yet the plan's own. */
const standing = (s: AskState, e: EventLike, now: number) => offers(s, e.id).filter((o, i, all) => all.findIndex((x) => x.by === o.by) === i && !isAt(e, o) && o.start! > now && now - o.at <= ASK_DAYS * DAY);
/** Who can be asked in a space: everybody in it who can answer, but whoever asks. */
const othersOf = (space: AskState["spaces"][number] | undefined, by: string, canJoin: boolean) => (space?.members ?? []).map((m) => m.id).filter((id) => id !== by && canAnswer(space!, id, canJoin));
/** Everybody who decides about an offer has said yes to it. */
const allSaidYes = (s: AskState, o: Ask, canJoin: boolean) => {
  const asked = whoDecides(s, o.items[0], o.by, othersOf(byId(s.spaces, o.spaceId), o.by, canJoin));
  return Object.keys(o.answers ?? {}).length > 0 && asked.every((id) => o.answers?.[id] === "yes");
};
const words = (o: Ask) => Object.values(o.answers ?? {}), isYes = (a: AskAnswer) => a === "yes";
/** One of them was taken: everybody is being asked afresh, so a time offered before it isn't a question any more. */
const settledAt = (s: AskState, e: EventLike, canJoin: boolean) => Math.max(0, ...offers(s, e.id).filter((o) => words(o).includes("change") || allSaidYes(s, o, canJoin)).map((o) => o.at));
/** Every yes to an offer is in, nobody has said another word since, and the plan isn't there yet. */
export const isAgreed = (s: AskState, ask: Ask, now: number, canJoin: boolean): boolean => {
  const e = byId(s.events, ask.items[0]), left = othersOf(byId(s.spaces, ask.spaceId), ask.by, canJoin);
  return !!e && left.length > 0 && standing(s, e, now).includes(ask) && allSaidYes(s, ask, canJoin) && words(ask).every(isYes) && ask.at >= settledAt(s, e, canJoin);
};
/** Offers still to be answered, newest first. The last yes closes one (it moved the plan there), and so does any other word. */
export const openOffers = (s: AskState, e: EventLike, now: number, canJoin: boolean): Ask[] => {
  const settled = settledAt(s, e, canJoin);
  return standing(s, e, now).filter((o) => o.at > settled && words(o).every(isYes));
};
/** The time a plan has is one I offered or said yes to, or everybody who decides did. */
export const isWanted = (s: AskState, e: EventLike, canJoin: boolean): boolean => offers(s, e.id).some((o) => isAt(e, o) && (o.by === ME || o.answers?.[ME] === "yes" || allSaidYes(s, o, canJoin)));
/** What I had to say about other times for a plan, now that I move it by hand: my own offers, and those I could answer. */
export const saidBefore = (s: AskState, e: EventLike, to: { start: number; end: number }, now: number) => {
  const all = offers(s, e.id).filter((o) => o.start !== to.start || o.end !== to.end);
  return { mine: all.filter((o) => o.by === ME), theirs: all.filter((o, i) => o.by !== ME && all.findIndex((x) => x.by === o.by) === i && o.start! > now && now - o.at <= ASK_DAYS * DAY && o.answers?.[ME] !== "no") };
};
const yesTo = (a: Ask) => Object.keys(a.answers ?? {}).filter((id) => a.answers![id] === "yes");
/** Who is in at the time an offer brought: whoever offered it and whoever said yes. Moving the plan took their answers off. */
const cameAlong = (a: Ask): string[] => [a.by, ...yesTo(a)];
/** My answer to a plan is off again. Then so is what I said about the very time it has, or other phones still count me in. */
export const withoutMine = (asks: readonly Ask[], e: EventLike): Ask[] => asks.flatMap((a) => {
  if (a.kind !== "event" || a.items[0] !== e.id || !a.start || !isAt(e, a)) return [a];
  if (a.by !== ME) return [a.answers?.[ME] === "yes" ? answered(a, ME, null) : a];
  // It also holds the yes of the others: it goes once each of them has their own answer down.
  return yesTo(a).every((id) => e.rsvp?.[id]) ? [] : [a];
});
/**
 * Plans with who said yes to the very time they have now among those going. So who's in and who shares the cost agree on
 * every phone. Mine is left out, only my own phone writes my answers down (`takenOffers`).
 */
export function withTaken<E extends EventLike>(events: readonly E[], asks: readonly Ask[]): E[] {
  return events.map((e) => {
    const by = asks.filter((a) => a.kind === "event" && a.items[0] === e.id && !!a.start && isAt(e, a)).flatMap(cameAlong).filter((id) => id !== ME && !e.rsvp?.[id]);
    return by.length ? { ...e, rsvp: { ...e.rsvp, ...Object.fromEntries(by.map((id) => [id, "going" as const])) } } : e;
  });
}
/** Times I offered or said yes to that became the plan's: I'm in, I said so then. Only my own phone may write that down. */
export const takenOffers = (s: AskState, now: number): Ask[] => s.asks.filter((a) => {
  const e = a.start && cameAlong(a).includes(ME) ? byId(s.events, a.items[0]) : undefined;
  return !!e && isAt(e, a) && e.end > now && !e.rsvp?.[ME];
});

/** I asked about the plan first, so another time I say is where it goes. */
export const isMyPlan = (s: Pick<AskState, "asks">, eventId: string) => firstAsk(s, eventId)?.by === ME;

/** Who says yes to another time for a plan: whoever asked about it first, else everybody (`others`). */
export function whoDecides(s: Pick<AskState, "asks">, eventId: string, by: string, others: string[]): string[] {
  const maker = firstAsk(s, eventId)?.by;
  return maker && maker !== by && others.includes(maker) ? [maker] : others;
}

/** What stands behind an ask right now, or undefined when what it was about is gone. */
export function viewOf(s: AskState, ask: Ask, now: number, canJoin: boolean): AskView | undefined {
  const space = byId(s.spaces, ask.spaceId);
  if (!space) return undefined;
  const others = othersOf(space, ask.by, canJoin);
  const here = <T extends { spaceId: string }>(x: T | undefined) => (x && x.spaceId === ask.spaceId ? x : undefined);
  const own = { ...(ask.answers ?? {}) } as Record<string, Said>;
  const old = now - ask.at > ASK_DAYS * DAY;
  const make = (v: Omit<AskView, "ask" | "waiting"> & { settled?: boolean }): AskView => {
    const { settled, ...rest } = v;
    return { ask, ...rest, waiting: settled || v.over ? [] : v.asked.filter((id) => !v.said[id]) };
  };
  switch (ask.kind) {
    case "event": {
      const e = here(byId(s.events, ask.items[0]));
      if (!e) return undefined;
      if (ask.start) {
        const asked = whoDecides(s, e.id, ask.by, others);
        // A no stays: whoever offered it reads it there. It needs everybody's yes, so any other word settles it.
        return make({ titles: [e.title], asked, said: own, over: !standing(s, e, now).includes(ask) || allSaidYes(s, ask, canJoin), settled: Object.values(own).some((a) => a !== "yes"), when: ask.start });
      }
      const open = new Set(openOffers(s, e, now, canJoin).map((o) => o.by)), said: Record<string, Said> = {};
      for (const id of others) {
        const a = e.rsvp?.[id];
        if (a) said[id] = a === "going" ? "yes" : a;
        // The time they offered or agreed to is the plan's time now: that was their yes.
        else if (offers(s, e.id).some((o) => isAt(e, o) && cameAlong(o).includes(id))) said[id] = "yes";
        else if (open.has(id)) said[id] = "change";
      }
      return make({ titles: [e.title], asked: others, said, over: old || e.end <= now, when: e.start });
    }
    case "task": {
      const t = here(byId(s.tasks, ask.items[0]));
      if (!t || t.private) return undefined;
      // Given to one person, it is that person's to answer.
      const asked = t.assignee && t.assignee !== ask.by && !own[t.assignee] ? others.filter((id) => id === t.assignee) : others;
      return make({ titles: [t.title], asked, said: own, over: old || t.done, settled: Object.values(own).some((a) => a !== "no"), when: t.due ? Date.parse(`${t.due}T12:00`) : undefined });
    }
    case "shopping": {
      const items = ask.items.map((id) => here(byId(s.shopping, id))).filter((x): x is ShopLike => !!x);
      if (!items.length) return undefined;
      const left = items.filter((x) => !x.done);
      return make({ titles: (left.length ? left : items).map((x) => (x.qty ? `${x.qty} ${x.title}` : x.title)), asked: others, said: own, over: old || items.every((x) => x.done), settled: Object.values(own).includes("yes") });
    }
    case "poll": {
      const p = here(byId(s.polls, ask.items[0]));
      if (!p) return undefined;
      const said = { ...own };
      for (const o of p.options) for (const id of o.votes) said[id] = "yes";
      return make({ titles: [p.question], asked: others, said, over: old || !!p.confirmedOptionId || (!!p.deadline && Date.parse(`${p.deadline}T23:59`) < now), when: p.deadline ? Date.parse(`${p.deadline}T12:00`) : undefined });
    }
    case "expense": {
      const c = here(byId(s.expenses, ask.items[0]));
      if (!c) return undefined;
      const part = new Set([c.paidBy, ...c.shares.map((x) => x.memberId)]);
      return make({ titles: [c.title], asked: others.filter((id) => part.has(id)), said: own, over: old });
    }
  }
}

const views = (s: AskState, now: number, canJoin: boolean) => s.asks.map((a) => viewOf(s, a, now, canJoin)).filter((v): v is AskView => !!v);

/** What the others asked me and I haven't answered, the soonest first. A plan stands in it once. */
export function waitingForMe(s: AskState, now: number, canJoin: boolean): AskView[] {
  const mine = views(s, now, canJoin).filter((v) => v.ask.by !== ME && v.waiting.includes(ME));
  // A new time for a plan is the question that is left of it.
  const moved = new Set(mine.filter((v) => v.ask.start).map((v) => v.ask.items[0]));
  const seen = new Set<string>();
  return mine
    .filter((v) => v.ask.kind !== "event" || !!v.ask.start || !moved.has(v.ask.items[0]))
    .sort((a, b) => (a.when ?? Infinity) - (b.when ?? Infinity) || b.ask.at - a.ask.at)
    .filter((v) => { const k = v.ask.kind + v.ask.items.join(); if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * What I asked and is still open, or was answered and I have known it for less than two days; what is newest to me first.
 * `seenAt`: since when this phone has shown these answers. Undefined: they are new.
 */
export function askedByMe(s: AskState, now: number, canJoin: boolean, seenAt: (v: AskView) => number | undefined = () => undefined): AskView[] {
  const news = (v: AskView) => (Object.keys(v.said).length ? Math.max(v.ask.at, seenAt(v) ?? now) : v.ask.at);
  return views(s, now, canJoin).filter((v) => v.ask.by === ME && !v.over && v.asked.length > 0 && (v.waiting.length > 0 || now - news(v) < 2 * DAY)).sort((a, b) => news(b) - news(a));
}

/** Sets one person's answer, or takes it back. */
export function answered(ask: Ask, memberId: string, a: AskAnswer | null): Ask {
  const { answers: _was, ...rest } = ask;
  const next = { ..._was };
  if (a) next[memberId] = a; else delete next[memberId];
  return Object.keys(next).length ? { ...rest, answers: next } : rest;
}
