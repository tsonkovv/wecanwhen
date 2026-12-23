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

/** After a press everything has settled: the size is there to read, at no cost to the tap. */
const SETTLED_MS = 500;

/**
 * Measures whatever is pressed. The first time that is while the finger comes down, which makes
 * the browser work out the page there and then; from then on a press uses the depth it knows and
 * looks again afterwards (a tab gets wider once you are on it). Returns a function that stops.
 */
export function measurePresses(): () => void {
  const measure = (el: HTMLElement) => { if (el.offsetWidth) el.style.setProperty("--press", String(pressDepth(el.offsetWidth))); };
  const down = (e: PointerEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(MEASURED) : null;
    if (!el) return;
    if (el.style.getPropertyValue("--press")) setTimeout(measure, SETTLED_MS, el);
    else measure(el);
  };
  document.addEventListener("pointerdown", down, { capture: true, passive: true });
  return () => document.removeEventListener("pointerdown", down, { capture: true });
}
