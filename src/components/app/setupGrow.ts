/**
 * The finished setup card grows into Today (brain T-060 item C, T-056 step 2).
 * SetupFlow notes where its card stood the moment it finishes; the first screen
 * of the app (AppGate) then opens out of that rectangle: a clip that widens from
 * the card to the whole page. CSS does the motion (`.setup-grow` in moments.css),
 * reduced motion is a cut. Nothing is kept: the note lives in memory for 3 s.
 */
import { prefersReducedMotion } from "@/lib/prefs";

type Note = { top: number; right: number; bottom: number; left: number; at: number };
let note: Note | null = null;

/** Called by the setup flow just before it hands over to the app. */
export function noteSetupCard(card: Element | null) {
  if (!card) return;
  const r = card.getBoundingClientRect();
  if (!r.width || !r.height) return;
  note = { top: r.top, right: r.right, bottom: r.bottom, left: r.left, at: Date.now() };
}

/** Plays the grow on `target` (the app's main area) if setup just finished. Returns true if it played. */
export function growFromSetup(target: HTMLElement | null): boolean {
  const n = note;
  note = null;
  // A step's done moment still in the air belongs to the setup screen, not to Today.
  if (n) document.querySelectorAll("body > .moment").forEach((m) => m.remove());
  if (!n || !target || Date.now() - n.at > 3000 || prefersReducedMotion()) return false;
  const box = target.getBoundingClientRect();
  if (!box.width || !box.height) return false;
  const px = (v: number) => `${Math.max(0, Math.round(v))}px`;
  target.style.setProperty("--grow-top", px(n.top - box.top));
  target.style.setProperty("--grow-right", px(box.right - n.right));
  target.style.setProperty("--grow-bottom", px(box.bottom - n.bottom));
  target.style.setProperty("--grow-left", px(n.left - box.left));
  target.classList.add("setup-grow");
  const done = () => {
    target.classList.remove("setup-grow");
    for (const k of ["top", "right", "bottom", "left"]) target.style.removeProperty(`--grow-${k}`);
  };
  setTimeout(done, 600);
  return true;
}
