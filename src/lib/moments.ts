/**
 * Small moments (WCW-100): each kind of thing gets its own little sign that it
 * landed, drawn for what it is, instead of one burst copied everywhere.
 * A plan stays the big payoff (celebrate(), the confetti). The rest are quiet:
 * a to-do box ticks itself, groceries drop into a basket, poll bars rise, a coin
 * splits in two, a note writes its lines, a shift stamp presses down, a photo
 * develops; a finished to-do or chore gets a green seal that ticks and glows
 * outward (the last one cleared in a space gets the full burst). ~0.9 s each, ease-out, no bounce (overshoot is kept for payoffs).
 *
 * Drawn on a small paper disc at the element that caused it (or low centre, where
 * the eye lands as a sheet leaves), on <body> so it survives
 * a navigation and never blocks input. Reduced motion: haptic only.
 * Styles: src/app/app/moments.css.
 */
import { celebrate } from "./celebrate";
import { haptic, prefersReducedMotion, type HapticKind } from "./prefs";

export type MomentKind = "event" | "task" | "shopping" | "poll" | "expense" | "note" | "shift" | "photo" | "done";

// Static artwork only: nothing typed by a person ever goes into this markup.
const ART: Record<Exclude<MomentKind, "event">, string> = {
  task: `<rect class="m-draw m-box" x="9" y="9" width="30" height="30" rx="9" pathLength="1"/><path class="m-draw m-tick" d="M16.5 24.5l5 5L31.5 19" pathLength="1"/>`,
  shopping: `<rect class="m-drop" x="14" y="20" width="7" height="7" rx="2"/><rect class="m-drop" x="22" y="17" width="7" height="10" rx="2"/><rect class="m-drop" x="29" y="21" width="6" height="6" rx="2"/><g class="m-basket"><path class="m-draw" d="M8 23h32l-3.5 15.5a2 2 0 0 1-2 1.5h-21a2 2 0 0 1-2-1.5z" pathLength="1"/></g>`,
  poll: `<path class="m-draw m-base" d="M9 38h30" pathLength="1"/><rect class="m-bar" x="12" y="24" width="6" height="14" rx="2"/><rect class="m-bar" x="21" y="12" width="6" height="26" rx="2"/><rect class="m-bar" x="30" y="19" width="6" height="19" rx="2"/>`,
  expense: `<path class="m-half m-left" d="M24 13a11 11 0 0 0 0 22z"/><path class="m-half m-right" d="M24 13a11 11 0 0 1 0 22z"/><path class="m-draw m-cut" d="M24 9v30" pathLength="1"/>`,
  note: `<g class="m-paper"><path class="m-sheet" d="M13 8h16l7 7v23a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"/><path class="m-draw m-line" d="M16 22h14" pathLength="1"/><path class="m-draw m-line" d="M16 28h16" pathLength="1"/><path class="m-draw m-line" d="M16 34h9" pathLength="1"/></g>`,
  shift: `<circle class="m-ink" cx="24" cy="24" r="13"/><circle class="m-ring" cx="24" cy="24" r="15"/>`,
  // Done (a to-do or chore finished): a green seal fills, a white tick draws, short rays go out.
  done: `<g class="m-rays">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<g transform="rotate(${a} 24 24)"><path class="m-ray" d="M24 4.5v5"/></g>`).join("")}</g><circle class="m-seal" cx="24" cy="24" r="14"/><path class="m-draw m-tick" d="M17.5 24.5l4.5 4.5 8.5-9" pathLength="1"/>`,
  photo: `<g class="m-print"><rect class="m-frame" x="10" y="8" width="28" height="33" rx="3"/><rect class="m-image" x="13" y="11" width="22" height="22" rx="1.5"/></g>`,
};

const FEEL: Record<Exclude<MomentKind, "event">, HapticKind> = {
  task: "select", shopping: "tap", poll: "select", expense: "tap", note: "soft", shift: "success", photo: "success", done: "success",
};

/** Long enough for the whole drawing plus its exit (moments.css). */
const LIFE_MS = 1000;

export function moment(kind: MomentKind, from?: Element | DOMRect | null) {
  if (typeof window === "undefined") return;
  if (kind === "event") return celebrate(from);
  haptic(FEEL[kind]);
  if (prefersReducedMotion()) return;
  const r = from instanceof Element ? (from.isConnected ? from.getBoundingClientRect() : null) : from;
  const x = r && r.width ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r && r.height ? r.top + r.height / 2 : window.innerHeight * 0.6;
  const el = document.createElement("div");
  el.className = `moment moment-${kind}`;
  el.setAttribute("aria-hidden", "true");
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  el.innerHTML = `<svg viewBox="-4 -4 56 56" width="72" height="72"><circle class="m-disc" cx="24" cy="24" r="27"/>${ART[kind]}</svg>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), LIFE_MS);
}
