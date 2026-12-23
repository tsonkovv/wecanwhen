/**
 * The way back (WCW-220). A phone app on the Home Screen has no back button of its own, so every
 * screen that isn't a tab says where you came from and takes you there, to the spot you left.
 * Pure: src/lib/trail.ts keeps the trail, BackLink draws the link.
 */
import { homeOf, isTab } from "./screenMove";

/** One screen on the way here: its whole address, and how far down it you were. */
export interface Stop { at: string; y: number }

export const pathOf = (address: string) => address.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

const LONGEST = 8;

/** The trail once you have opened `at`. A tab starts over; a screen already on the trail is a step back to it. */
export function visit(trail: readonly Stop[], at: string): Stop[] {
  const path = pathOf(at);
  const seen = trail.findIndex((s) => pathOf(s.at) === path);
  const before = isTab(path) ? [] : seen >= 0 ? trail.slice(0, seen) : trail;
  return [...before, { at, y: 0 }].slice(-LONGEST);
}

/**
 * Where "back" goes from `path`. The trail may not know this screen yet (it is being opened now):
 * then you came from its last stop. With no trail (a link, a reload) it is `home`: the tab this screen
 * lives under, or something nearer when the screen knows it (Meals: its own space).
 */
export function backFrom(trail: readonly Stop[], path: string, home: string = homeOf(path)): Stop {
  const seen = trail.findIndex((s) => pathOf(s.at) === pathOf(path));
  const from = seen >= 0 ? trail[seen - 1] : trail.at(-1);
  return from ?? { at: home, y: 0 };
}
