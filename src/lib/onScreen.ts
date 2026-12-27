/**
 * Whether anything of this kind can be seen right now. Being in the page isn't enough: every row keeps
 * its closed menu there, and with one to-do on Today no offer or reminder ever opened (WCW-252).
 */
export const isShowing = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].some((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden");
