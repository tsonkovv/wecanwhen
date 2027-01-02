/**
 * What our picture cards are made of (WCW-146, WCW-228): a paper slip on a soft backdrop, faces,
 * a highlighter stroke, a rubber stamp. Drawn on this device (canvas -> PNG), nothing is uploaded.
 */
import { avatarSvg } from "./avatars";
import type { FaceHue } from "./domain/faceHue";
import { initialsOf, tallyGroups } from "./domain/pollResult";
import { pictureName } from "./pictureName";

export interface CardFace { name: string; avatar?: string }

export const PALETTE = {
  light: { bg: "#FFF7F3", paper: "#FFFFFF", ink: "#2E1649", muted: "#6D6380", rule: "#ECE3EE", lime: "#E6F29A", onLime: "#2E1649", stamp: "#D9542C", accent: "#6A4BD6", glow: "rgba(201,167,242,0.5)" },
  dark: { bg: "#1A1225", paper: "#261B36", ink: "#FBF7FF", muted: "#C2B6D6", rule: "#3A2D50", lime: "#E6F29A", onLime: "#2E1649", stamp: "#FF8A63", accent: "#C9A7F2", glow: "rgba(169,139,247,0.32)" },
};
export const DOTS = ["#C9A7F2", "#FFB38C", "#9FD8F5", "#E6F29A", "#F5A9C9", "#B9E3C6"];
/** Which of them is a person's own colour in the app (WCW-220). */
export const DOT_OF: Record<FaceHue, number> = { you: 0, orange: 1, blue: 2, yellow: 3, pink: 4, green: 5 };

export type CardPalette = typeof PALETTE.light;

/** Seeded randomness, so the same poll always draws the same wobbles and specks. */
export function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** What a reader takes for one letter: a flag or an emoji with a skin tone is several to the computer, and half of one is a broken sign. */
const letters = (text: string) => (typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter().segment(text)].map((x) => x.segment) : [...text]);

export function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const parts = letters(text), short = () => `${parts.join("").trimEnd()}…`;
  while (parts.length > 1 && ctx.measureText(short()).width > max) parts.pop();
  return short();
}

export function highlighter(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, rnd: () => number) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  const steps = 10;
  ctx.moveTo(x - 8, y + h * (0.2 + rnd() * 0.1));
  for (let i = 1; i <= steps; i++) ctx.lineTo(x - 8 + ((w + 16) * i) / steps, y + h * (0.16 + rnd() * 0.12));
  for (let i = steps; i >= 0; i--) ctx.lineTo(x - 8 + ((w + 16) * i) / steps, y + h * (0.9 + rnd() * 0.08));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A pen stroke from a to b that wobbles a touch, like a hand keeping score. */
export function stroke(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, rnd: () => number) {
  ctx.beginPath();
  ctx.moveTo(ax + (rnd() - 0.5) * 3, ay);
  ctx.quadraticCurveTo((ax + bx) / 2 + (rnd() - 0.5) * 6, (ay + by) / 2, bx + (rnd() - 0.5) * 3, by);
  ctx.stroke();
}

/** Tally marks ending at `right`; returns the width they took. Groups of five: four down, one across. */
export function tally(ctx: CanvasRenderingContext2D, right: number, mid: number, count: number, color: string, rnd: () => number, font: string): number {
  const groups = tallyGroups(count);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  if (!groups) {
    ctx.font = font;
    ctx.textAlign = "right";
    const t = `× ${count}`;
    ctx.fillText(t, right, mid + 12);
    const w = ctx.measureText(t).width;
    ctx.restore();
    return w;
  }
  const gap = 15, groupGap = 26, h = 44;
  const widths = groups.map((n) => Math.min(n, 4) * gap - gap + 10);
  const total = widths.reduce((a, b) => a + b, 0) + groupGap * (groups.length - 1);
  let x = right - total;
  ctx.lineWidth = 5;
  for (let g = 0; g < groups.length; g++) {
    const n = groups[g];
    const x0 = x;
    for (let i = 0; i < Math.min(n, 4); i++) stroke(ctx, x0 + 5 + i * gap, mid - h / 2, x0 + 5 + i * gap + (rnd() - 0.5) * 4, mid + h / 2, rnd);
    if (n === 5) stroke(ctx, x0 - 6, mid + h / 2 - 6, x0 + widths[g] + 6, mid - h / 2 + 8, rnd);
    x += widths[g] + groupGap;
  }
  ctx.restore();
  return total;
}

/** The rubber stamp: a double-ruled box with the word, pressed at an angle, with specks where the ink missed. */
export function stamp(ctx: CanvasRenderingContext2D, cx: number, cy: number, word: string, font: string, ink: string, paper: string, rnd: () => number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((8 * Math.PI) / 180);
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.max(220, ctx.measureText(word).width + 76);
  const h = 96;
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 16); ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 9); ctx.stroke();
  ctx.fillText(word, 0, 3);
  // Specks: where the stamp didn't quite touch the paper.
  ctx.globalAlpha = 1;
  ctx.fillStyle = paper;
  for (let i = 0; i < 70; i++) {
    const r = 0.8 + rnd() * 2.2;
    ctx.beginPath();
    ctx.arc((rnd() - 0.5) * w, (rnd() - 0.5) * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return { w, h };
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

/** A person's face for the card: their drawn animal, or initials on a pastel disc. */
export async function face(person: CardFace | undefined, i: number): Promise<(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ring: string, font: string) => void> {
  const svg = person?.avatar ? avatarSvg(person.avatar, 256) : "";
  const img = svg ? await loadImage(`data:image/svg+xml,${encodeURIComponent(svg)}`) : null;
  return (ctx, cx, cy, r, ring, font) => {
    ctx.save();
    ctx.fillStyle = ring;
    ctx.beginPath(); ctx.arc(cx, cy, r + 6, 0, Math.PI * 2); ctx.fill();
    if (img) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = DOTS[i % DOTS.length];
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2E1649";
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initialsOf(person?.name ?? "").slice(0, 2), cx, cy + 2);
    }
    ctx.restore();
  };
}

/** The slip every design sits on: a paper card put down a little crooked. The caller restores the context. `outline` cuts the paper to another shape. */
export function slip(ctx: CanvasRenderingContext2D, pal: CardPalette, dark: boolean, W: number, x: number, y: number, w: number, h: number, outline = () => ctx.roundRect(x, y, w, h, 44)) {
  ctx.save();
  ctx.translate(W / 2, y + h / 2);
  ctx.rotate((-1.2 * Math.PI) / 180);
  ctx.translate(-W / 2, -(y + h / 2));
  ctx.shadowColor = dark ? "rgba(0,0,0,0.45)" : "rgba(46,22,73,0.16)";
  ctx.shadowBlur = 56;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = pal.paper;
  ctx.beginPath(); outline(); ctx.fill();
  ctx.shadowColor = "transparent";
}

export function backdrop(ctx: CanvasRenderingContext2D, pal: CardPalette, W: number, H: number) {
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.88, 90, 30, W * 0.88, 90, 620);
  g.addColorStop(0, pal.glow);
  g.addColorStop(1, pal.glow.replace(/[\d.]+\)$/, "0)")); // fades out in its own colour: towards black it left a grey band
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/** Where the card was made, quiet at its foot. */
export function signature(ctx: CanvasRenderingContext2D, pal: CardPalette, ui: string, W: number, y: number, text: string) {
  ctx.fillStyle = pal.muted;
  ctx.font = `600 30px ${ui}`;
  ctx.textAlign = "center";
  ctx.fillText(text, W / 2, y);
}

/** PNG of a card. An iPhone shows its name while you share it, and no picture (WCW-256): so it is what the card is about. */
export async function cardFile(c: HTMLCanvasElement, about: string): Promise<File> {
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  return new File([blob], pictureName(about), { type: "image/png" });
}
