/**
 * One press for everything you can tap (WCW-219).
 *
 * Every button, chip, day and card dips the moment it is pressed and eases back, without a
 * bounce. Two things decide how it feels, and both live here:
 *
 * - who counts as pressed. Astryx's press controller does (`data-astryx-press`): inside
 *   something that scrolls it waits until the finger is not scrolling, so a flick through a
 *   list never lights up the rows under the thumb, and a quick tap still shows. Our own
 *   controls join it by spreading `pressable`.
 * - how deep. The same few pixels at any size, not the same per cent: 4 % of a full-width
 *   button is a lurch, 4 % of a round one can't be felt.
 *
 * Styles: src/app/app/press.css.
 */

import { act } from "./acts";
import { prefersReducedMotion } from "./prefs";

/** Spread on a control of our own (`<button {...pressable}>`) to give it the shared press. */
export const pressable = { "data-astryx-pressable": "", "data-press": "" } as const;
/** The same, for words you tap in a line of text: they dim instead of moving. */
export const pressableText = { "data-astryx-pressable": "", "data-press": "text" } as const;

/** What press.css scales; the ones that set their own depth in CSS are left to it. */
const MEASURED = '[data-press=""], .astryx-button, .astryx-clickable-card, .astryx-selectable-card, .astryx-thumbnail, .space-tabs .astryx-tab';

/** The scale that takes about 3.5 px off a round button and 6.5 px off a full-width one. */
export function pressDepth(width: number): number {
  if (!(width > 0)) return 0.97;
  const scale = 1 - (3 + Math.min(width, 340) * 0.01) / width;
  return Math.round(Math.max(scale, 0.88) * 1000) / 1000;
}

/** What has an icon that acts when it is used (acts.ts). The tab bar stays calm: it is used too often. */
const ACTING = '.astryx-button, .astryx-clickable-card, .nav .add, [data-press=""]';
const CALM = ".nav li:not(.add-item)";

/** Longer than the light takes to go out (press.css). */
const LIT_MS = 600;

/**
 * Follows every press: how deep it goes and where in the control the finger is (its light, and a
 * chip's fill, start there; press.css). Both are read in the next frame, not while the finger comes
 * down: there the browser would have to work out the page twice before it could show the press.
 * Only the control that is pressed carries the light (`data-lit`), and only until it is out: on
 * every button of a screen it made each tap slower.
 * When a control is used its icon acts (acts.ts); not for a key, and not with less motion.
 * Returns a function that stops.
 */
export function measurePresses(): () => void {
  let lit: HTMLElement | null = null;
  const out = new WeakMap<HTMLElement, number>();
  const up = () => {
    if (!lit) return;
    const el = lit;
    lit = null;
    out.set(el, window.setTimeout(() => el.removeAttribute("data-lit"), LIT_MS));
  };
  const down = (e: PointerEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(MEASURED) : null;
    if (!el) return;
    if (lit !== el) up(); // a second finger: the first one's light still goes out
    window.clearTimeout(out.get(el));
    el.setAttribute("data-lit", "");
    lit = el;
    requestAnimationFrame(() => {
      const width = el.offsetWidth;
      if (!width) return;
      const box = el.getBoundingClientRect(), depth = String(pressDepth(width));
      if (el.style.getPropertyValue("--press") !== depth) el.style.setProperty("--press", depth);
      el.style.setProperty("--px", `${Math.round(e.clientX - box.left)}px`);
      el.style.setProperty("--py", `${Math.round(e.clientY - box.top)}px`);
    });
  };
  const used = (e: MouseEvent) => {
    if (!e.detail || !(e.target instanceof Element)) return;
    const el = e.target.closest(ACTING);
    if (!el || el.closest(CALM) || el.getAttribute("aria-disabled") === "true" || prefersReducedMotion()) return;
    // Once the screen has answered, not in that same frame: there it held the answer up (WCW-220).
    requestAnimationFrame(() => setTimeout(() => act(el)));
  };
  document.addEventListener("pointerdown", down, { capture: true, passive: true });
  document.addEventListener("pointerup", up, { capture: true, passive: true });
  document.addEventListener("pointercancel", up, { capture: true, passive: true });
  document.addEventListener("click", used, { capture: true });
  return () => {
    document.removeEventListener("pointerdown", down, { capture: true });
    document.removeEventListener("pointerup", up, { capture: true });
    document.removeEventListener("pointercancel", up, { capture: true });
    document.removeEventListener("click", used, { capture: true });
  };
}
