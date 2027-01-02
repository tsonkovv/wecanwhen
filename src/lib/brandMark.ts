/**
 * The W with its two dots, letter for letter as it stands in public/brand/mark.svg (brandMark.test.ts holds them together). Our
 * pictures carry it in their own code: a phone without a connection has no copy of that file, and a card must not leave with a
 * gap where the mark belongs. To change the mark, change the file, then this.
 */
export const BRAND_MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" role="img" aria-label="WeCanWhen">
  <defs>
    <linearGradient id="wcw-g" x1="0" y1="0" x2="1" y2="0.35">
      <stop offset="0" stop-color="#A98BF7"/>
      <stop offset="0.5" stop-color="#E59BE0"/>
      <stop offset="1" stop-color="#FFB38C"/>
    </linearGradient>
  </defs>
  <path d="M18 46 C20 72 30 84 42 82 C52 80 56 70 60 58 C64 70 68 80 78 82 C90 84 100 72 102 46" fill="none" stroke="url(#wcw-g)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="38" cy="20" r="13.5" fill="#B48FF4"/>
  <circle cx="82" cy="20" r="13.5" fill="#F9A3A8"/>
</svg>`;

/** Its shape, from its viewBox. */
export const BRAND_MARK_RATIO = 120 / 100;

/** The mark as an address an <img> can load. A size has to be in it: without one some browsers draw nothing on a canvas. */
export const brandMarkSrc = () => `data:image/svg+xml,${encodeURIComponent(BRAND_MARK.replace("<svg ", `<svg width="480" height="400" `))}`;
