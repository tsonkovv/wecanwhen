import { cloudEnabled } from "./cloud/client";
import { othersHere } from "./domain/people";
import { participantsFor, sharedWindows } from "./plan";
import type { Space, State } from "./store";

export * from "./domain/people";

const HOUR = 3_600_000;

/**
 * Whether these people have had a first time together: a plan in the space, or an hour everybody
 * marked free, also one that has passed. Everything that asks for something, such as Pro, waits for
 * this and not for a marked day: setup itself marks days (WCW-252). Where people can join, somebody has to
 * have joined: with a name you typed and a plan of your own, the one free week was offered and spent alone.
 */
export function hasShared(s: State, space: Space | undefined, canJoin = cloudEnabled): boolean {
  if (!space || space.kind === "personal" || !othersHere(space, canJoin).size) return false;
  if (s.events.some((e) => e.spaceId === space.id)) return true;
  const ps = participantsFor(s, space);
  if (!ps.every((p) => p.intervals.some((x) => x.status === "free"))) return false;
  const all = ps.flatMap((p) => p.intervals);
  const range = { from: Math.min(...all.map((x) => x.start)), to: Math.max(...all.map((x) => x.end)) };
  return sharedWindows(s, space, { ...range, minMs: HOUR }).length > 0;
}
