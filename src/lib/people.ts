import { findCandidateWindows } from "./domain/availability";
import { hasCompany, type SpaceLike } from "./domain/people";
import { participantsFor, restedWindows } from "./plan";
import type { Space, State } from "./store";

export * from "./domain/people";

const HOUR = 3_600_000;

/**
 * Whether these people have had a first time together: a plan in the space, or an hour everybody
 * marked free, also one that has passed. Everything that asks for something, such as Pro, waits for
 * this and not for a marked day: setup itself marks days (WCW-252).
 */
export function hasShared(s: State, space: Space | undefined): boolean {
  if (!space || space.kind === "personal" || !hasCompany((space as SpaceLike).members)) return false;
  if (s.events.some((e) => e.spaceId === space.id)) return true;
  const ps = participantsFor(s, space);
  if (!ps.every((p) => p.intervals.some((x) => x.status === "free"))) return false;
  const all = ps.flatMap((p) => p.intervals);
  const range = { rangeStart: Math.min(...all.map((x) => x.start)), rangeEnd: Math.max(...all.map((x) => x.end)) };
  return restedWindows(ps, findCandidateWindows(ps, { ...range, minDurationMs: HOUR, includePossible: false }), HOUR).length > 0;
}
