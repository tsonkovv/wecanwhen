/**
 * Peak-end moment: a short burst of brand-coloured pieces when a plan becomes real
 * (a poll is confirmed, a free window is turned into a plan). Pieces start at the
 * element that was tapped (origin-aware) and fly along arcs (see .burst in
 * globals.css). Lives on <body>, so it keeps playing across a client navigation.
 * Skipped entirely when the person prefers reduced motion (phone or app setting). Never blocks input.
 */
import { haptic, prefersReducedMotion } from "./prefs";
const COLOURS = ["var(--shared)", "var(--periwinkle)", "var(--social)", "var(--travel)", "var(--violet)"];

export function celebrate(from?: Element | DOMRect | null) {
  if (typeof window === "undefined") return;
  // The feel comes first and stays with reduced motion: a haptic is not motion on screen.
  haptic("success");
  if (prefersReducedMotion()) return;
  const r = from instanceof Element ? from.getBoundingClientRect() : from;
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight * 0.6;
  const burst = document.createElement("div");
  burst.className = "burst";
  burst.setAttribute("aria-hidden", "true");
  burst.style.transform = `translate(${x}px, ${y}px)`;
  for (let i = 0; i < 18; i++) {
    const piece = document.createElement("i");
    const angle = (i / 18) * Math.PI * 2;
    piece.style.background = COLOURS[i % COLOURS.length];
    piece.style.setProperty("--dx", `${Math.round(Math.cos(angle) * (50 + Math.random() * 60))}px`);
    piece.style.setProperty("--up", `${Math.round(-40 - Math.random() * 50)}px`);
    piece.style.setProperty("--rot", `${Math.round(Math.random() * 540 - 270)}deg`);
    piece.appendChild(document.createElement("b"));
    burst.appendChild(piece);
  }
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 900);
}
