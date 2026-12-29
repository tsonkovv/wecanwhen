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

export interface PersonLike { id: string; name?: string; /** has joined with an account */ account?: boolean }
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

/** The names in a space that nobody has joined for yet. */
export const notJoined = <M extends PersonLike>(space: { members: readonly M[] }): M[] => space.members.filter((m) => m.id !== ME && !m.account);

/** The others who are really here. Without accounts in the build (`canJoin` false) a name is all there can be, so there it counts. */
export const othersHere = (space: { members: readonly PersonLike[] } | undefined, canJoin: boolean): Set<string> =>
  canJoin ? othersWithAccount(space) : new Set((space?.members ?? []).filter((m) => m.id !== ME).map((m) => m.id));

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
