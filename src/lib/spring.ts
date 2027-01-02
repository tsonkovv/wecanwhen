/**
 * A spring that brings something home, starting at the speed the finger let it go (WCW-219).
 *
 * Critically damped, like everyday motion on iPhone: it never swings past its place, however
 * hard the flick. Solved exactly and handed to the browser as frames, so it runs off the main
 * thread and needs no library.
 */

/** The app's one way of arriving (--ease-out in globals.css), for motion that is started from script. */
export const EASE_OUT = "cubic-bezier(.24, 1, .4, 1)";

/** Seconds-scale of Apple's "response" for moving things: how soon it is nearly there. */
const RESPONSE_MS = 350;
const FRAME_MS = 16;
const LONGEST_MS = 700;

/** Where it is every 16 ms on its way from `x` px to 0, first to last. `v` is px per ms, positive the way x grows. */
export function springHome(x: number, v = 0): number[] {
  const w = (2 * Math.PI) / RESPONSE_MS;
  // Faster than this it would cross its place and come back: a bounce, which only a payoff gets.
  const speed = x >= 0 ? Math.max(v, -w * x) : Math.min(v, -w * x);
  const at = (t: number) => (x + (speed + w * x) * t) * Math.exp(-w * t);
  const path = [x];
  for (let t = FRAME_MS; t < LONGEST_MS && Math.abs(at(t)) > 0.5; t += FRAME_MS) path.push(at(t));
  return [...path, 0];
}

/** How long that path takes. */
export const springMs = (path: number[]) => (path.length - 1) * FRAME_MS;

/** Past the last page there is nothing to pull in: it follows less and less, instead of stopping dead. */
export const resist = (x: number, width: number) => (x * width * 0.35) / (width + 0.35 * Math.abs(x) * 2);
