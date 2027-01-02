/**
 * Ways through the air for things that move (WCW-255): a throw instead of a ruler line, and a
 * pill that stretches on its way. Worked out as plain points and handed to the browser as frames,
 * so they run off the main thread and need no library.
 */

/** The browser's own `cubic-bezier()`, for frames that are worked out in script: how far it is at time `t` (0 to 1). */
export function curve(x1: number, y1: number, x2: number, y2: number) {
  const along = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let low = 0, high = 1;
    for (let i = 0; i < 24; i++) {
      const u = (low + high) / 2;
      if (along(x1, x2, u) < t) low = u; else high = u;
    }
    return along(y1, y2, (low + high) / 2);
  };
}

const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const times = (frames: number) => Array.from({ length: frames + 1 }, (_, i) => i / frames);

export type Spot = { x: number; y: number; scale: number };

/** Leaves the hand quickly, slows a little as it lands. */
const THROW = curve(0.4, 0.1, 0.6, 1);

/**
 * From one spot to another the way a thrown thing goes: up a little (`lift` px over the higher of
 * the two), over, and down into its place. Straight below it, it would only fall: `aside` carries
 * it round that far, in px. Where it is at time `t` (0 to 1).
 */
export function throwAt(from: Spot, to: Spot, lift: number, aside: number, t: number): Spot {
  const over = { x: mix(from.x, to.x, 0.5) + aside * 2, y: Math.min(from.y, to.y) - lift };
  const p = THROW(t), q = 1 - p;
  return {
    x: q * q * from.x + 2 * q * p * over.x + p * p * to.x,
    y: q * q * from.y + 2 * q * p * over.y + p * p * to.y,
    scale: mix(from.scale, to.scale, p),
  };
}

/** The whole way as frames, for a place that stands still. */
export const arc = (from: Spot, to: Spot, lift: number, aside = 0, frames = 24): Spot[] =>
  times(frames).map((t) => throwAt(from, to, lift, aside, t));

export type Pill = { x: number; wide: number; squash: number };

/** The app's one way of arriving, EASE_OUT in spring.ts. */
const ARRIVE = curve(0.24, 1, 0.4, 1);
/** The most a pill grows on its way, in px, and how much flatter it is then. */
const MOST = 34, FLATTER = 0.1;

/**
 * A pill on its way to the next place: the edge in front goes exactly as it always did, the edge
 * behind comes a little later, so it is longer and a touch flatter in between. It never swings past
 * its place, and takes no longer than before.
 */
export function pillPath(from: { x: number; wide: number }, to: { x: number; wide: number }, frames = 20): Pill[] {
  const way = to.x - from.x;
  const give = Math.min(Math.abs(way) * 0.32, MOST);
  return times(frames).map((t) => {
    const p = ARRIVE(t);
    const bulge = 6.75 * t * (1 - t) ** 2; // 0 at both ends, most a third of the way in
    const behind = give * bulge;
    return {
      x: mix(from.x, to.x, p) - (way > 0 ? behind : 0),
      wide: mix(from.wide, to.wide, p) + behind,
      squash: 1 - FLATTER * bulge * (give / MOST),
    };
  });
}
