/**
 * Peak-end moment: a short burst of brand-coloured pieces when a plan becomes real
 * (a poll is confirmed, a free window is turned into a plan). Pieces start at the
 * element that was tapped (origin-aware) and fly along arcs (see .burst in
 * globals.css). Lives outside the page (onTop), so it keeps playing across a client navigation.
 * Skipped entirely when the person prefers reduced motion (phone or app setting). Never blocks input.
 */
import { onTop } from "./onTop";
import { haptic, prefersReducedMotion } from "./prefs";
/** The payoff gets its full length (WCW-072): 24 pieces, a higher arc and a 1.2 s fall. */
const PIECES = 24;
const COLOURS = ["var(--shared)", "var(--periwinkle)", "var(--social)", "var(--travel)", "var(--violet)"];

export function celebrate(from?: Element | DOMRect | null) {
  if (typeof window === "undefined") return;
  // The feel comes first and stays with reduced motion: a haptic is not motion on screen.
  haptic("success");
  if (prefersReducedMotion()) return;
  const box = from instanceof Element ? from.getBoundingClientRect() : from;
  // Something further down the page: from the middle then, where it can be seen.
  const r = box && box.bottom > 0 && box.top < window.innerHeight ? box : null;
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight * 0.6;
  const burst = document.createElement("div");
  burst.className = "burst";
  burst.setAttribute("aria-hidden", "true");
  burst.style.transform = `translate(${x}px, ${y}px)`;
  for (let i = 0; i < PIECES; i++) {
    const piece = document.createElement("i");
    const angle = (i / PIECES) * Math.PI * 2 + Math.random() * 0.3;
    // The outer piece carries the sideways way, the inner one the height; only the inner one is painted.
    const paint = document.createElement("b");
    paint.style.background = COLOURS[i % COLOURS.length];
    piece.style.setProperty("--dx", `${Math.round(Math.cos(angle) * (70 + Math.random() * 90))}px`);
    piece.style.setProperty("--up", `${Math.round(-70 - Math.random() * 80)}px`);
    piece.style.setProperty("--rot", `${Math.round(Math.random() * 720 - 360)}deg`);
    piece.appendChild(paint);
    burst.appendChild(piece);
  }
  onTop(burst);
  setTimeout(() => burst.remove(), 1400);
}
