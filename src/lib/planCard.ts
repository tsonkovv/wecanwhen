"use client";
/**
 * The "It's a plan" card (WCW-055): after a plan is confirmed, one tap puts a
 * picture of it in the group chat. Drawn on this device (canvas -> PNG), 4:5 so
 * it fills a chat bubble and an Instagram post. It looks like a ticket you'd pin
 * to the fridge, not a template: a paper stub tilted by hand, a highlighter
 * stroke under the day, initials in the space's pastels. Holds only what the
 * plan holds: title, when, who's in.
 */
import { tr } from "./i18n";
import { fontOf, shareOrSave, wrap } from "./togetherCard";
import { whoLine, type PlanCardPerson } from "./planCardText";

const INK = "#2E1649";
const MUTED = "#6D6380";
const PAPER = "#FFFFFF";
const CANVAS = "#FFF7F3";
const LIME = "#E6F29A";
const DOTS = ["#C9A7F2", "#FFB38C", "#9FD8F5", "#E6F29A", "#F5A9C9", "#B9E3C6"];

export interface PlanCardInput {
  title: string;
  /** "Saturday" */
  day: string;
  /** "19 December" */
  date: string;
  /** "19:00–23:00", or "All day" */
  time: string;
  space: string;
  people: PlanCardPerson[];
  me: string;
}

/** A line that wobbles a little, like a pen: seeded, so the same plan draws the same. */
function wobble(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function highlighter(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: () => number) {
  ctx.save();
  ctx.fillStyle = LIME;
  ctx.beginPath();
  const steps = 10;
  ctx.moveTo(x - 6, y + h * (0.15 + rnd() * 0.1));
  for (let i = 1; i <= steps; i++) ctx.lineTo(x - 6 + ((w + 12) * i) / steps, y + h * (0.1 + rnd() * 0.12));
  for (let i = steps; i >= 0; i--) ctx.lineTo(x - 6 + ((w + 12) * i) / steps, y + h * (0.88 + rnd() * 0.1));
  ctx.closePath();
  ctx.globalAlpha = 0.95;
  ctx.fill();
  ctx.restore();
}

export async function drawPlanCard(p: PlanCardInput): Promise<HTMLCanvasElement> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 40px ${ui}`)]);
  } catch {}
  const rnd = wobble(p.title + p.date);

  ctx.fillStyle = CANVAS;
  ctx.fillRect(0, 0, W, H);

  // Measure the title first: the tear line sits under it, the ticket fits its content.
  const tw = W - 192, tx = 96, r = 44;
  const inner = tw - 144;
  ctx.font = `700 56px ${display}`;
  const all = wrap(ctx, p.title, inner);
  const lines = all.slice(0, 3);
  if (all.length > 3) lines[2] = lines[2].replace(/\s*\S*$/, "…");
  const topH = 330 + (lines.length - 1) * 68 + 90; // space label, headline, title, breathing room
  const bottomH = 440; // day, date, time, who's in
  const th = topH + bottomH;
  const ty = Math.round((H - th) / 2) - 40;
  const stubY = ty + topH; // the perforation

  // The ticket, tilted a touch, as if put down by hand.
  ctx.save();
  ctx.translate(W / 2, ty + th / 2);
  ctx.rotate((-1.6 * Math.PI) / 180);
  ctx.translate(-W / 2, -(ty + th / 2));
  ctx.shadowColor = "rgba(46,22,73,0.16)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.roundRect(tx, ty, tw, th, r);
  ctx.fill();
  ctx.shadowColor = "transparent";
  // notches where you'd tear it
  ctx.fillStyle = CANVAS;
  for (const nx of [tx, tx + tw]) { ctx.beginPath(); ctx.arc(nx, stubY, 30, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = "#E4DAE8";
  ctx.lineWidth = 4;
  ctx.setLineDash([2, 18]);
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(tx + 52, stubY); ctx.lineTo(tx + tw - 52, stubY); ctx.stroke();
  ctx.setLineDash([]);

  const left = tx + 72;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // Top half: the plan.
  ctx.fillStyle = MUTED;
  ctx.font = `600 34px ${ui}`;
  ctx.fillText(p.space, left, ty + 100);

  ctx.fillStyle = INK;
  ctx.font = `800 104px ${display}`;
  ctx.fillText(tr("It’s a plan."), left, ty + 230);

  ctx.font = `700 56px ${display}`;
  let y = ty + 330;
  for (const l of lines) { ctx.fillText(l, left, y); y += 68; }

  // Bottom half: when, with a highlighter stroke under the day.
  ctx.font = `800 92px ${display}`;
  const dayW = ctx.measureText(p.day).width;
  highlighter(ctx, left, stubY + 70, dayW, 92, rnd);
  ctx.fillStyle = INK;
  ctx.fillText(p.day, left, stubY + 150);
  ctx.font = `600 44px ${ui}`;
  ctx.fillStyle = INK;
  ctx.fillText(p.date, left, stubY + 222);
  ctx.fillStyle = MUTED;
  ctx.fillText(p.time, left, stubY + 282);

  // Who's in: initials in pastels, then the sentence.
  const who = whoLine(p.people, p.me);
  const shown = p.people.slice(0, 5);
  let dx = left;
  const dy = stubY + 372;
  for (let i = 0; i < shown.length; i++) {
    ctx.fillStyle = DOTS[i % DOTS.length];
    ctx.beginPath(); ctx.arc(dx + 30, dy, 30, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PAPER; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `800 26px ${ui}`;
    ctx.textAlign = "center";
    ctx.fillText(shown[i].name.slice(0, 1).toUpperCase(), dx + 30, dy + 9);
    dx += 46;
  }
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = `600 36px ${ui}`;
  const whoX = shown.length ? dx + 34 : left;
  ctx.fillText(wrap(ctx, who, tx + tw - 72 - whoX)[0] ?? "", whoX, dy + 12);
  ctx.restore();

  // Signature, quiet: where it was planned, not an ad.
  ctx.fillStyle = MUTED;
  ctx.font = `600 32px ${ui}`;
  ctx.textAlign = "center";
  ctx.fillText(tr("planned on wecanwhen.app"), W / 2, H - 70);
  return c;
}

/** Draws the card and hands it to the share sheet with a line of text, or downloads it. */
export async function sharePlanCard(p: PlanCardInput, text: string) {
  const c = await drawPlanCard(p);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  const file = new File([blob], "wecanwhen-plan.png", { type: "image/png" });
  return shareOrSave(file, text);
}
