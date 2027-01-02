/**
 * Who is really here (WCW-252). A name you typed is not a person who joined, and the app says and
 * offers only what is true for these people now. Every screen asks here, so none of them decides on
 * its own from "there is a second name" or "a day is marked".
 *
 * `../people.ts` adds what needs the calendar (hasShared) and is what the screens import; the store
 * itself uses this file. No framework imports.
 */

/** The person holding this phone, as in the store and in sync. */
const ME = "me";

/** What somebody's place in a space is called once their account is deleted, and what an id without a person is called (QA-08). */
export const FORMER_MEMBER = "Former member";

export interface PersonLike { id: string; name?: string; /** has joined with an account */ account?: boolean; /** has voted through a poll's link */ byLink?: boolean }
export interface SpaceLike<M extends PersonLike = PersonLike> { id: string; kind: string; members: readonly M[] }
interface Facts {
  spaces: readonly SpaceLike[];
  activeSpaceId: string | null;
  events: readonly { spaceId: string }[];
  availability: readonly { spaceId: string; memberId: string; end: number }[];
}

/** Somebody besides you is in the space, if only by name. */
export const hasCompany = (members: readonly unknown[]) => members.length >= 2;

/** The people in a space who have joined with their own account, without me. */
export const othersWithAccount = (space: { members: readonly PersonLike[] } | undefined): Set<string> =>
  new Set((space?.members ?? []).filter((m) => m.account && m.id !== ME).map((m) => m.id));

/** The names in a space that nobody has joined for yet. Somebody who deleted their account isn't waited for. */
export const notJoined = <M extends PersonLike>(space: { members: readonly M[] }): M[] => space.members.filter((m) => m.id !== ME && !m.account && m.name !== FORMER_MEMBER);

/** The others who are really here. Without accounts in the build (`canJoin` false) a name is all there can be, so there it counts; somebody who deleted their account is no longer here. */
export const othersHere = (space: { members: readonly PersonLike[] } | undefined, canJoin: boolean): Set<string> =>
  canJoin ? othersWithAccount(space) : new Set((space?.members ?? []).filter((m) => m.id !== ME && m.name !== FORMER_MEMBER).map((m) => m.id));

/** Somebody else is in one of your spaces. */
export const hasSomebody = (spaces: readonly SpaceLike[], canJoin: boolean): boolean =>
  spaces.some((x) => x.kind !== "personal" && othersHere(x, canJoin).size > 0);

/**
 * Whether this person's days can be filled in here: mine, and those of names without an account, whose rota you may
 * know. The server refuses the rest (WCW-D43), and what it refuses would show on this phone alone: free time together
 * that isn't there. Days only: an answer or a vote is that person's word, so it is never given for them (WCW-256).
 */
export const mayActFor = (space: { members: readonly PersonLike[] } | undefined, memberId: string): boolean => !othersWithAccount(space).has(memberId);

/** Who can answer a plan on a phone of their own: me, and everybody who has joined. */
export const canAnswer = (space: { members: readonly PersonLike[] } | undefined, memberId: string, canJoin: boolean): boolean =>
  memberId === ME || othersHere(space, canJoin).has(memberId);

interface Answered {
  spaces: readonly SpaceLike[];
  events: readonly { spaceId: string; rsvp?: Record<string, string> }[];
  polls: readonly { spaceId: string; options: readonly { votes: string[] }[] }[];
}
/**
 * The planner without what an earlier version let you answer or vote for a name nobody had joined as (WCW-256): kept, it
 * stood there as their word and nobody could take it back. Only for spaces that are on this device alone (`isSynced`
 * false): what the account holds comes down without it. The votes a name gave through a poll's own link stay; a plan
 * can't be answered from a link.
 */
export function ownAnswersOnly<S extends Answered>(s: S, isSynced: (spaceId: string) => boolean): S {
  const names = new Map(s.spaces.filter((x) => !isSynced(x.id)).map((x) => [x.id, new Map(notJoined(x).map((m) => [m.id, m]))]));
  const answerGiven = (spaceId: string, id: string) => !!names.get(spaceId)?.has(id);
  const voteGiven = (spaceId: string, id: string) => answerGiven(spaceId, id) && !names.get(spaceId)!.get(id)!.byLink;
  const isEvent = (e: S["events"][number]) => Object.keys(e.rsvp ?? {}).some((id) => answerGiven(e.spaceId, id));
  const isPoll = (p: S["polls"][number]) => p.options.some((o) => o.votes.some((id) => voteGiven(p.spaceId, id)));
  if (!s.events.some(isEvent) && !s.polls.some(isPoll)) return s;
  const own = (e: S["events"][number]) => {
    const left = Object.entries(e.rsvp!).filter(([id]) => !answerGiven(e.spaceId, id));
    return { ...e, rsvp: left.length ? Object.fromEntries(left) : undefined };
  };
  return {
    ...s,
    events: s.events.map((e) => (isEvent(e) ? own(e) : e)),
    polls: s.polls.map((p) => (isPoll(p) ? { ...p, options: p.options.map((o) => ({ ...o, votes: o.votes.filter((id) => !voteGiven(p.spaceId, id)) })) } : p)),
  };
}

/** You have marked some time yourself, free or busy. */
export const hasMarkedTime = (availability: readonly { memberId: string }[], me: string) => availability.some((a) => a.memberId === me);

/** The people in a space who haven't said anything about the time from now on, me included. */
export const timesMissing = <M extends PersonLike>(s: Pick<Facts, "availability">, space: SpaceLike<M>, now: number): M[] =>
  space.members.filter((m) => !s.availability.some((a) => a.spaceId === space.id && a.memberId === m.id && a.end > now));

/** There is, or was, a plan with somebody else. */
export const hasSharedPlan = (s: Pick<Facts, "spaces" | "events">): boolean => {
  const shared = new Set(s.spaces.filter((x) => x.kind !== "personal" && hasCompany(x.members)).map((x) => x.id));
  return s.events.some((e) => shared.has(e.spaceId));
};

/**
 * Whether there is something to come back to every day. A new shared space waits: until somebody has
 * joined, somebody else has times, or there is a plan, "1 day in a row" counted setup itself and
 * Tonight was about a person who has never been here. A space for one person never waits.
 */
export function hasBegun(s: Facts): boolean {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  if (!shared.length || s.events.length || s.spaces.some((x) => x.id === s.activeSpaceId && x.kind === "personal")) return true;
  return shared.some((x) => othersWithAccount(x).size > 0 || s.availability.some((a) => a.spaceId === x.id && a.memberId !== ME));
}
