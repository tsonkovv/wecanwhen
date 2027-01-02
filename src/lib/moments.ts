/**
 * Small moments (WCW-100): each kind of thing gets its own little sign that it
 * landed, drawn for what it is, instead of one burst copied everywhere.
 * A plan stays the big payoff (celebrate(), the confetti). The rest are quiet:
 * a to-do box ticks itself, groceries drop into a basket, poll bars rise, a coin
 * splits in two, a note writes its lines, a reminder is hung on a string, a shift stamp presses down, a photo
 * develops; a finished to-do or chore gets a green seal that ticks and glows
 * outward (the last one cleared in a space gets the full burst). ~0.9 s each, ease-out, no bounce (overshoot is kept for payoffs).
 *
 * Drawn on a small paper disc: in the toast that says what landed (its leading
 * slot, <MomentMark>), or at the thing itself (a to-do's tick box, a painted day),
 * above everything and outside the page (onTop), so it survives
 * a navigation and never blocks input. Reduced motion: haptic only.
 * Styles: src/app/app/moments.css.
 */
import { celebrate } from "./celebrate";
import { onTop } from "./onTop";
import { arc } from "./path";
import { haptic, prefersReducedMotion, type HapticKind } from "./prefs";

export type MomentKind = "event" | "task" | "shopping" | "poll" | "expense" | "note" | "reminder" | "shift" | "photo" | "done";

// Static artwork only: nothing typed by a person ever goes into this markup.
const ART: Record<Exclude<MomentKind, "event">, string> = {
  task: `<rect class="m-draw m-box" x="9" y="9" width="30" height="30" rx="9" pathLength="1"/><path class="m-draw m-tick" d="M16.5 24.5l5 5L31.5 19" pathLength="1"/>`,
  shopping: `<rect class="m-drop" x="14" y="20" width="7" height="7" rx="2"/><rect class="m-drop" x="22" y="17" width="7" height="10" rx="2"/><rect class="m-drop" x="29" y="21" width="6" height="6" rx="2"/><g class="m-basket"><path class="m-draw" d="M8 23h32l-3.5 15.5a2 2 0 0 1-2 1.5h-21a2 2 0 0 1-2-1.5z" pathLength="1"/></g>`,
  poll: `<path class="m-draw m-base" d="M9 38h30" pathLength="1"/><rect class="m-bar" x="12" y="24" width="6" height="14" rx="2"/><rect class="m-bar" x="21" y="12" width="6" height="26" rx="2"/><rect class="m-bar" x="30" y="19" width="6" height="19" rx="2"/>`,
  expense: `<path class="m-half m-left" d="M24 13a11 11 0 0 0 0 22z"/><path class="m-half m-right" d="M24 13a11 11 0 0 1 0 22z"/><path class="m-draw m-cut" d="M24 9v30" pathLength="1"/>`,
  note: `<g class="m-paper"><path class="m-sheet" d="M13 8h16l7 7v23a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z"/><path class="m-draw m-line" d="M16 22h14" pathLength="1"/><path class="m-draw m-line" d="M16 28h16" pathLength="1"/><path class="m-draw m-line" d="M16 34h9" pathLength="1"/></g>`,
  // A label hung on a string: it swings once and hangs still.
  reminder: `<path class="m-draw m-line" d="M7 12q17 9 34 0" pathLength="1"/><g class="m-tag"><path class="m-thread" d="M24 16.5v5"/><path class="m-label" d="M18 21.5h12l3 4v12a2.5 2.5 0 0 1-2.5 2.5h-13a2.5 2.5 0 0 1-2.5-2.5v-12z"/><path class="m-word" d="M20 30h8M20 34.5h5"/></g>`,
  shift: `<circle class="m-ink" cx="24" cy="24" r="13"/><circle class="m-ring" cx="24" cy="24" r="15"/>`,
  // Done (a to-do or chore finished): a green seal fills, a white tick draws, short rays go out.
  done: `<g class="m-rays">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<g transform="rotate(${a} 24 24)"><path class="m-ray" d="M24 4.5v5"/></g>`).join("")}</g><circle class="m-seal" cx="24" cy="24" r="14"/><path class="m-draw m-tick" d="M17.5 24.5l4.5 4.5 8.5-9" pathLength="1"/>`,
  photo: `<g class="m-print"><rect class="m-frame" x="10" y="8" width="28" height="33" rx="3"/><rect class="m-image" x="13" y="11" width="22" height="22" rx="1.5"/></g>`,
};

const FEEL: Record<Exclude<MomentKind, "event">, HapticKind> = {
  task: "select", shopping: "tap", poll: "select", expense: "tap", note: "soft", reminder: "soft", shift: "success", photo: "success", done: "success",
};

/** Long enough for the whole drawing plus its exit (moments.css). */
const LIFE_MS = 1000;

/** The vibration that goes with a kind (a plan's is in celebrate()). */
export function momentFeel(kind: MomentKind) {
  if (kind === "event") celebrate();
  else haptic(FEEL[kind]);
}

/** The drawing for a toast's leading slot (<MomentMark>): plays once and stays. */
export const markSvg = (kind: Exclude<MomentKind, "event">) =>
  `<svg viewBox="-4 -4 56 56" width="40" height="40" aria-hidden="true"><circle class="m-disc" cx="24" cy="24" r="27"/>${ART[kind]}</svg>`;

/**
 * A moment drawn at the thing it is about (the tick box, the painted day). With no
 * such element on screen it is felt, not drawn: a mark floating over some other
 * card would point the eye at the wrong thing (design gate on PR 178).
 */
export function moment(kind: MomentKind, from: Element | null) {
  if (typeof window === "undefined") return;
  if (kind === "event") return celebrate(from);
  haptic(FEEL[kind]);
  if (prefersReducedMotion() || !from || !from.isConnected) return;
  const r = from.getBoundingClientRect();
  if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return;
  const el = document.createElement("div");
  el.className = `moment moment-${kind}`;
  el.setAttribute("aria-hidden", "true");
  el.style.transform = `translate(${Math.round(r.left + r.width / 2)}px, ${Math.round(r.top + r.height / 2)}px)`;
  el.innerHTML = `<svg viewBox="-4 -4 56 56" width="72" height="72"><circle class="m-disc" cx="24" cy="24" r="27"/>${ART[kind]}</svg>`;
  onTop(el);
  setTimeout(() => el.remove(), LIFE_MS);
}

/**
 * Where the eye is (Plamen 2026-12-16: "on the line with the text is not the same"):
 * the toast's mark first plays big, centred just above the toast, then flies in an arc
 * (WCW-255) into its place at the start of the toast and stays there. The toast still says what
 * landed, so nothing is left floating over another card (design gate, PR 178).
 * Draw 0.7 s, then a 0.42 s flight; transform and opacity only. Reduced motion: the
 * mark simply sits in the toast.
 */
export function flyToMark(kind: Exclude<MomentKind, "event">, target: HTMLElement) {
  if (typeof window === "undefined" || prefersReducedMotion() || typeof target.animate !== "function") return;
  target.style.visibility = "hidden";
  const BIG = 104;
  const el = document.createElement("div");
  el.className = `moment moment-${kind} is-flying`;
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<svg viewBox="-4 -4 56 56" width="${BIG}" height="${BIG}"><circle class="m-disc" cx="24" cy="24" r="27"/>${ART[kind]}</svg>`;
  // Place it against where the toast comes to rest, not where it is mid-entry.
  const toast = target.closest<HTMLElement>(".astryx-toast") ?? target;
  const settled = Promise.race([
    Promise.all(toast.getAnimations().map((a) => a.finished.catch(() => undefined))),
    new Promise((r) => setTimeout(r, 450)),
  ]);
  settled.then(() => requestAnimationFrame(() => {
    if (!target.isConnected) { target.style.visibility = ""; return; }
    // Measure the whole toast (a poll toast runs to three lines) so the mark never sits on it,
    // and keep following it while the mark plays: an older toast leaving restacks this one.
    const x = window.innerWidth / 2;
    const place = () => Math.max(BIG, toast.getBoundingClientRect().top - BIG / 2 - 16);
    let y = place();
    el.style.transform = `translate(${x}px, ${y}px)`;
    onTop(el);
    let follow = 0;
    const track = () => {
      if (!toast.isConnected) return;
      const ny = place();
      if (ny !== y) { y = ny; el.style.transform = `translate(${x}px, ${y}px)`; }
      follow = requestAnimationFrame(track);
    };
    follow = requestAnimationFrame(track);
    // It lands on the very same drawing, waiting in its slot at the same size: one is taken for the other.
    // A toast wears the theme the other way round (dark on a light page), so the colours come along.
    const land = () => {
      const slot = target.querySelectorAll<SVGElement>("svg *");
      el.querySelectorAll("svg *").forEach((flown, i) => {
        const { fill, stroke } = getComputedStyle(flown);
        if (slot[i]) Object.assign(slot[i].style, { fill, stroke });
      });
      target.style.visibility = "";
      el.remove();
    };
    setTimeout(() => {
      cancelAnimationFrame(follow);
      if (!target.isConnected) return land();
      const r = target.getBoundingClientRect();
      const way = arc({ x, y, scale: 1 }, { x: r.left + r.width / 2, y: r.top + r.height / 2, scale: r.width / BIG }, 36);
      const fly = el.animate(way.map((p) => ({ transform: `translate(${p.x}px, ${p.y}px) scale(${p.scale})` })), { duration: 420, fill: "forwards" });
      fly.onfinish = land;
      fly.oncancel = land;
    }, 700);
  }));
}
