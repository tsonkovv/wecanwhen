/**
 * Puts a purely decorative element (a burst, a moment) on screen above everything, sheets,
 * dialogs and toasts included (WCW-219). Those live in the browser's top layer, where no
 * z-index reaches, so the mark that flies into a toast used to pass behind it. It is added
 * inside the app's theme, so it wears the same colours as the screen under it (the one in the page:
 * the root has the theme too, but not the colours of a style like Meadow), and outside the page's
 * own content, so it plays on across a page change. Its own CSS undoes a popover's box and lets taps
 * through. Browsers without popovers keep the z-index.
 */
export function onTop(el: HTMLElement): void {
  (document.querySelector("body [data-astryx-theme]") ?? document.body).appendChild(el);
  if (typeof el.showPopover !== "function") return;
  el.popover = "manual";
  try { el.showPopover(); } catch { el.popover = null; }
}
