/**
 * A photo you close goes back into the print it came from (WCW-255), like a window into the Dock on
 * a Mac: the end nearest to its place goes first and the rest is drawn in after it. The viewer
 * itself is gone at once and takes no more taps; what flies is a picture of the photo on top of
 * everything. Drawn in thin strips on one canvas, as no transform bends a picture.
 *
 * Nothing flies, and the viewer closes as it always did, with reduced motion, when the print isn't
 * on screen, or when the photo was already thrown away with a finger.
 */
import { onTop } from "./onTop";
import { curve } from "./path";
import { prefersReducedMotion } from "./prefs";

const MS = 440;
/** How much later the far side sets off, as a share of the whole way. */
const LATE = 0.42;
/** From here on the print itself comes back. */
const LAND = 0.86;
/** A strip's height on the open photo, in px. */
const STRIP = 3;

const DRAWN = curve(0.45, 0, 0.35, 1);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/** The part of the image element that the picture itself covers (it is fitted into it whole). */
function pictureIn(img: HTMLImageElement): DOMRect {
  const r = img.getBoundingClientRect();
  const fit = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
  const w = img.naturalWidth * fit, h = img.naturalHeight * fit;
  return new DOMRect(r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h);
}

/** Opening is the same way round, without the bend: the photo grows out of its print, cut as the print cuts it. */
export function grow(img: HTMLImageElement | null | undefined, from: HTMLImageElement | null | undefined): void {
  if (!img || !from?.naturalWidth || prefersReducedMotion()) return;
  if (!img.naturalWidth) return img.addEventListener("load", () => grow(img, from), { once: true });
  const box = img.getBoundingClientRect(), b = from.getBoundingClientRect();
  if (!box.width || !b.width) return;
  const fit = Math.min(box.width / from.naturalWidth, box.height / from.naturalHeight);
  const k = Math.max(b.width / from.naturalWidth, b.height / from.naturalHeight) / fit;
  const cut = (all: number, print: number) => `${Math.max(0, (all - print / k) / 2)}px`;
  const x = b.left + b.width / 2 - box.left - box.width / 2, y = b.top + b.height / 2 - box.top - box.height / 2;
  // The viewer zooms from the photo's corner; this goes by its middle.
  const transformOrigin = "50% 50%";
  img.animate(
    [{ transformOrigin, transform: `translate(${x}px, ${y}px) scale(${k})`, clipPath: `inset(${cut(box.height, b.height)} ${cut(box.width, b.width)})` }, { transformOrigin, transform: "none", clipPath: "inset(0px 0px)" }],
    { duration: 300, easing: "cubic-bezier(.24, 1, .4, 1)", id: "grow" },
  );
}

/** `to`: the small picture it belongs to. `behind`: the colour the viewer had behind the photo. */
export function genie(img: HTMLImageElement | null | undefined, to: HTMLElement | null | undefined, behind: string): void {
  if (!img?.naturalWidth || !to?.isConnected || prefersReducedMotion()) return;
  // Without popovers (Safari 16, onTop.ts) it would pass unseen behind the sheet the print is in.
  if (to.closest("dialog[open]") && typeof to.showPopover !== "function") return;
  const a = pictureIn(img), b = to.getBoundingClientRect();
  if (!a.width || !b.width || b.bottom < 40 || b.top > window.innerHeight - 40 || b.right < 20 || b.left > window.innerWidth - 20) return;

  const canvas = document.createElement("canvas");
  const sharp = Math.min(window.devicePixelRatio || 1, 2);
  canvas.className = "genie";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = Math.round(window.innerWidth * sharp);
  canvas.height = Math.round(window.innerHeight * sharp);
  // Shown at the size it is drawn for: with a browser's bars in view, 100vh is taller than the window.
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  const pen = canvas.getContext("2d");
  if (!pen) return;
  // The photo once at the size it was seen: cheaper to cut strips from, and smoother when it gets small.
  const photo = document.createElement("canvas");
  photo.width = Math.round(a.width * sharp);
  photo.height = Math.round(a.height * sharp);
  photo.getContext("2d")?.drawImage(img, 0, 0, photo.width, photo.height);

  // A print shows the middle of the photo, so on its way in the photo loses what the print cuts off.
  const fill = Math.max(b.width / a.width, b.height / a.height);
  const cutX = (1 - b.width / fill / a.width) / 2, cutY = (1 - b.height / fill / a.height) / 2;
  const rows = Math.max(24, Math.round(a.height / STRIP));
  // The end nearer to the print leads, and every row after it follows in turn.
  const up = b.top + b.height / 2 < a.top + a.height / 2;
  /** Row `v` of the photo (0 top, 1 bottom) at time `t`. */
  const at = (v: number, t: number) => {
    const y = a.top + v * a.height;
    const p = Math.min(1, Math.max(0, (t - LATE * (up ? v : 1 - v)) / (1 - LATE)));
    const narrow = DRAWN(Math.min(1, p * 1.25)), down = DRAWN(p);
    return { y: mix(y, b.top + v * b.height, down), left: mix(a.left, b.left, narrow), right: mix(a.right, b.right, narrow), p: down };
  };

  to.style.visibility = "hidden";
  onTop(canvas);
  const done = () => { to.style.visibility = ""; canvas.remove(); };
  let start = 0;
  const draw = (now: number) => {
    start ||= now;
    const t = (now - start) / MS;
    if (t >= 1 || !to.isConnected) return done();
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.globalAlpha = (1 - t) ** 2;
    pen.fillStyle = behind;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    // The print hangs a little askew: it shows through at the very end instead of jumping there.
    if (t > LAND) to.style.visibility = "";
    pen.globalAlpha = Math.min(1, (1 - t) / (1 - LAND));
    pen.scale(sharp, sharp);
    let top = at(0, t);
    for (let i = 0; i < rows; i++) {
      const low = at((i + 1) / rows, t);
      const x = mix(0, cutX, top.p) * photo.width;
      const from = mix(i / rows, cutY + (i / rows) * (1 - 2 * cutY), top.p), until = mix((i + 1) / rows, cutY + ((i + 1) / rows) * (1 - 2 * cutY), low.p);
      const high = low.y - top.y;
      // A hair taller than its share, so no line shows between two strips.
      if (high > 0.02) pen.drawImage(photo, x, from * photo.height, photo.width - 2 * x, Math.max(1, (until - from) * photo.height), top.left, top.y, top.right - top.left, high + 0.6);
      top = low;
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
