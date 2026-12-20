"use client";
/**
 * The poll result card (WCW-146): a decided poll as a little piece of paper you
 * drop in the group chat. Drawn on this device (canvas -> PNG), nothing is uploaded.
 *
 * It reads like a ballot someone counted by hand: a rubber "Decided" stamp
 * pressed a little crooked (with the specks a real stamp leaves), the winner
 * under a highlighter stroke, every answer's votes as tally marks in groups of
 * five, and the drawn animals of the people who picked it. A date poll's winner
 * reads as the day it became. Sized to the poll: a short poll is a square mini
 * card, a long one grows to 4:5, never more. Holds only what the poll holds.
 */
import { avatarSvg } from "./avatars";
import { fmtTime } from "./dates";
import { formatLocale, tr } from "./i18n";
import { initialsOf, tallyGroups, type PollResult } from "./domain/pollResult";
import { pickedLine, shownName, verdictLine, type CardPerson } from "./pollCardText";
import { fontOf, wrap } from "./togetherCard";

const PALETTE = {
  light: { bg: "#FFF7F3", paper: "#FFFFFF", ink: "#2E1649", muted: "#6D6380", rule: "#ECE3EE", lime: "#E6F29A", onLime: "#2E1649", stamp: "#D9542C", accent: "#6A4BD6", glow: "rgba(201,167,242,0.5)" },
  dark: { bg: "#1A1225", paper: "#261B36", ink: "#FBF7FF", muted: "#C2B6D6", rule: "#3A2D50", lime: "#E6F29A", onLime: "#2E1649", stamp: "#FF8A63", accent: "#C9A7F2", glow: "rgba(169,139,247,0.32)" },
};
const DOTS = ["#C9A7F2", "#FFB38C", "#9FD8F5", "#E6F29A", "#F5A9C9", "#B9E3C6"];

export interface PollCardPerson extends CardPerson { avatar?: string }

export type PollCardShape = "post" | "story";

/** The plan a date poll became: who said Going (or, before anyone answered, who picked it). */
export interface PollCardPlan { title: string; going: PollCardPerson[]; answered: boolean }

export interface PollCardInput {
  result: PollResult;
  /** Set when the poll became a plan: the card is drawn as a calendar page with who's going. */
  plan?: PollCardPlan;
  shape?: PollCardShape;
  space: string;
  /** Names for every voter id on the card. */
  people: Record<string, PollCardPerson>;
  me: string;
  dark: boolean;
  initialsOnly: boolean;
}

/** Seeded randomness, so the same poll always draws the same wobbles and specks. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function highlighter(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, rnd: () => number) {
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
function stroke(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, rnd: () => number) {
  ctx.beginPath();
  ctx.moveTo(ax + (rnd() - 0.5) * 3, ay);
  ctx.quadraticCurveTo((ax + bx) / 2 + (rnd() - 0.5) * 6, (ay + by) / 2, bx + (rnd() - 0.5) * 3, by);
  ctx.stroke();
}

/** Tally marks ending at `right`; returns the width they took. Groups of five: four down, one across. */
function tally(ctx: CanvasRenderingContext2D, right: number, mid: number, count: number, color: string, rnd: () => number, font: string): number {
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
function stamp(ctx: CanvasRenderingContext2D, cx: number, cy: number, word: string, font: string, ink: string, paper: string, rnd: () => number) {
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

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

/** A person's face for the card: their drawn animal, or initials on a pastel disc. */
async function face(person: PollCardPerson | undefined, i: number): Promise<(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ring: string, font: string) => void> {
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

/** The winner, as it reads on the card: a date poll's time becomes its day; anything else is the answer. */
function headline(r: PollResult): { main: string; sub?: string } {
  if (r.start === undefined) return { main: r.winner.label };
  const lang = formatLocale();
  const s = new Date(r.start);
  const day = new Intl.DateTimeFormat(lang, { weekday: "long" }).format(s);
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "long" }).format(s);
  // fmtTime follows the app's own 12/24-hour setting.
  const time = r.end !== undefined ? `${fmtTime(r.start)}–${fmtTime(r.end)}` : fmtTime(r.start);
  return { main: day.charAt(0).toLocaleUpperCase(lang) + day.slice(1), sub: `${date} · ${time}` };
}

async function drawBallot(p: PollCardInput, bare = false): Promise<HTMLCanvasElement> {
  const W = 1080;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const r = p.result;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 36px ${ui}`), document.fonts.load(`700 36px ${ui}`)]);
  } catch {}
  const rnd = seeded(r.question + r.winner.id);
  const picked = r.pickedBy.slice(0, 6);
  const faces = await Promise.all(picked.map((id, i) => face(p.people[id], i)));

  // Measure first, on a scratch context: the card is as tall as the poll needs.
  const scratch = document.createElement("canvas").getContext("2d")!;
  const cardX = 72, cardW = W - 144, pad = 64;
  const left = cardX + pad, inner = cardW - pad * 2;
  scratch.font = `600 38px ${ui}`;
  const q = wrap(scratch, r.question.trim(), inner).slice(0, 2);
  if (wrap(scratch, r.question.trim(), inner).length > 2) q[1] = ellipsize(scratch, `${q[1]}…`, inner);
  const head = headline(r);
  let size = 120;
  let lines: string[] = [];
  for (; size >= 64; size -= 8) {
    scratch.font = `800 ${size}px ${display}`;
    lines = wrap(scratch, head.main, inner);
    if (lines.length <= 2 && lines.every((l) => scratch.measureText(l).width <= inner)) break;
  }
  if (lines.length > 2) { lines = lines.slice(0, 2); lines[1] = ellipsize(scratch, `${lines[1]}…`, inner); }
  lines = lines.map((l) => ellipsize(scratch, l, inner));
  const lineH = Math.round(size * 1.08);
  const rowH = 70;
  const rows = r.rows.length > 1 ? r.rows : [];
  const top = 150; // space name + stamp band
  const content = top + q.length * 48 + 34 + lines.length * lineH + (head.sub ? 62 : 0) + 74 + (rows.length ? 28 + rows.length * rowH + (r.more ? 50 : 0) : 0) + (picked.length ? 130 : 20) + 40;
  const cardH = content;
  const H = Math.min(1350, Math.max(1080, cardH + 72 + 150));
  const cardY = Math.round((H - 110 - cardH) / 2) + 10;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  if (!bare) backdrop(ctx, pal, W, H);

  // The slip, put down a little crooked.
  ctx.save();
  ctx.translate(W / 2, cardY + cardH / 2);
  ctx.rotate((-1.2 * Math.PI) / 180);
  ctx.translate(-W / 2, -(cardY + cardH / 2));
  ctx.shadowColor = p.dark ? "rgba(0,0,0,0.45)" : "rgba(46,22,73,0.16)";
  ctx.shadowBlur = 56;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = pal.paper;
  ctx.beginPath(); ctx.roundRect(cardX, cardY, cardW, cardH, 44); ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.muted;
  ctx.font = `600 32px ${ui}`;
  ctx.fillText(ellipsize(ctx, p.space, inner - 300), left, cardY + 96);

  let y = cardY + top;
  ctx.font = `600 38px ${ui}`;
  for (const l of q) { y += 48; ctx.fillText(l, left, y); }
  y += 34;

  // The winner, highlighted.
  ctx.font = `800 ${size}px ${display}`;
  for (let i = 0; i < lines.length; i++) {
    const w = ctx.measureText(lines[i]).width;
    if (i === 0) highlighter(ctx, left, y + lineH * 0.12, w, lineH * 0.92, pal.lime, rnd);
    y += lineH;
    ctx.fillStyle = i === 0 ? pal.onLime : pal.ink;
    ctx.fillText(lines[i], left, y - lineH * 0.16);
  }
  if (head.sub) {
    y += 62;
    ctx.fillStyle = pal.ink;
    ctx.font = `600 42px ${ui}`;
    ctx.fillText(ellipsize(ctx, head.sub, inner), left, y - 10);
  }

  // How it went.
  y += 74;
  ctx.fillStyle = pal.accent;
  ctx.font = `700 36px ${ui}`;
  ctx.fillText(ellipsize(ctx, verdictLine(r), inner), left, y - 14);

  // Every answer, with its votes kept as tally marks.
  if (rows.length) {
    y += 28;
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 14]);
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + inner, y); ctx.stroke();
    ctx.setLineDash([]);
    for (const row of rows) {
      const mid = y + rowH / 2;
      const used = tally(ctx, left + inner, mid, row.count, row.isWinner ? pal.stamp : pal.muted, rnd, `700 34px ${ui}`);
      ctx.textAlign = "left";
      ctx.fillStyle = row.isWinner ? pal.ink : pal.muted;
      ctx.font = `${row.isWinner ? 700 : 500} 34px ${ui}`;
      let x = left;
      if (row.isWinner) {
        ctx.fillStyle = pal.stamp;
        ctx.beginPath(); ctx.arc(x + 10, mid, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pal.ink;
        x += 34;
      }
      ctx.fillText(ellipsize(ctx, row.label, left + inner - used - 36 - x), x, mid + 12);
      y += rowH;
    }
    if (r.more) {
      ctx.fillStyle = pal.muted;
      ctx.font = `500 30px ${ui}`;
      ctx.fillText(tr("+ {n} more", { n: r.more }), left, y + 36);
      y += 50;
    }
  }

  // Who picked it: their faces, then the sentence.
  if (picked.length) {
    y += 30;
    const fr = 40;
    const cy = y + fr + 6;
    let x = left + fr + 6;
    for (let i = 0; i < faces.length; i++) { faces[i](ctx, x, cy, fr, pal.paper, `800 30px ${ui}`); x += fr * 1.45; }
    const people = r.pickedBy.map((id) => p.people[id] ?? { id, name: "?" });
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = pal.ink;
    ctx.font = `600 34px ${ui}`;
    const tx = x + fr * 0.6;
    ctx.fillText(ellipsize(ctx, pickedLine(people, p.me, p.initialsOnly), left + inner - tx), tx, cy + 12);
  }

  // The stamp last, so it sits on the paper like a real one.
  stamp(ctx, left + inner - 120, cardY + 86, tr("Decided").toLocaleUpperCase(formatLocale()), `800 44px ${display}`, pal.stamp, pal.paper, rnd);
  ctx.restore();

  if (!bare) signature(ctx, pal, ui, W, H - 62);
  return c;
}

/** The slip every design sits on: a paper card put down a little crooked. Returns the restore. */
function slip(ctx: CanvasRenderingContext2D, pal: typeof PALETTE.light, dark: boolean, W: number, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.translate(W / 2, y + h / 2);
  ctx.rotate((-1.2 * Math.PI) / 180);
  ctx.translate(-W / 2, -(y + h / 2));
  ctx.shadowColor = dark ? "rgba(0,0,0,0.45)" : "rgba(46,22,73,0.16)";
  ctx.shadowBlur = 56;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = pal.paper;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 44); ctx.fill();
  ctx.shadowColor = "transparent";
}

function backdrop(ctx: CanvasRenderingContext2D, pal: typeof PALETTE.light, W: number, H: number) {
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.88, 90, 30, W * 0.88, 90, 620);
  g.addColorStop(0, pal.glow);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/**
 * A plan's card: a tear-off calendar page (month band with binder rings, the day's
 * number, the weekday), the plan and its time beside it, then the faces and names
 * of who's going, and the times it beat as tally marks. Stamped "It's a plan".
 */
async function drawPlanPage(p: PollCardInput, plan: PollCardPlan, bare = false): Promise<HTMLCanvasElement> {
  const W = 1080;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const r = p.result;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 36px ${ui}`), document.fonts.load(`700 36px ${ui}`)]);
  } catch {}
  const rnd = seeded(r.question + r.winner.id + "plan");
  const lang = formatLocale();
  const start = new Date(r.start!);
  const people = plan.going.slice(0, 5);
  const extra = plan.going.length - people.length;
  const faces = await Promise.all(people.map((x, i) => face(x, i)));
  const others = r.rows.filter((x) => !x.isWinner).slice(0, 3);

  const cardX = 72, cardW = W - 144, pad = 64;
  const left = cardX + pad, inner = cardW - pad * 2;
  const calW = 280, calH = 320;
  const textX = left + calW + 48, textW = left + inner - textX;
  const scratch = document.createElement("canvas").getContext("2d")!;
  let tsize = 64;
  let tlines: string[] = [];
  for (; tsize >= 44; tsize -= 4) {
    scratch.font = `800 ${tsize}px ${display}`;
    tlines = wrap(scratch, plan.title, textW);
    if (tlines.length <= 3 && tlines.every((l) => scratch.measureText(l).width <= textW)) break;
  }
  if (tlines.length > 3) { tlines = tlines.slice(0, 3); tlines[2] = ellipsize(scratch, `${tlines[2]}…`, textW); }
  tlines = tlines.map((l) => ellipsize(scratch, l, textW));

  const top = 150;
  const whoH = people.length ? 62 + 206 : 0; // rule to heading, faces, names
  const rowH = 62;
  const content = top + calH + 60 + whoH + (others.length ? 40 + others.length * rowH : 0) + 56;
  const cardH = content;
  const H = Math.min(1350, Math.max(1080, cardH + 72 + 150));
  const cardY = Math.round((H - 110 - cardH) / 2) + 10;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  if (!bare) backdrop(ctx, pal, W, H);
  slip(ctx, pal, p.dark, W, cardX, cardY, cardW, cardH);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.muted;
  ctx.font = `600 32px ${ui}`;
  ctx.fillText(ellipsize(ctx, p.space, inner - 340), left, cardY + 96);

  // The calendar page.
  const cx = left, cy = cardY + top;
  ctx.save();
  ctx.shadowColor = p.dark ? "rgba(0,0,0,0.4)" : "rgba(46,22,73,0.14)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = p.dark ? "#FBF7FF" : "#FFFFFF";
  ctx.beginPath(); ctx.roundRect(cx, cy, calW, calH, 28); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = p.dark ? "transparent" : "#E4DAE8";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(cx, cy, calW, calH, 28); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx, cy, calW, calH, 28); ctx.clip();
  ctx.fillStyle = PALETTE.light.stamp;
  ctx.fillRect(cx, cy, calW, 84);
  ctx.restore();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 38px ${ui}`;
  ctx.textAlign = "center";
  ctx.fillText(new Intl.DateTimeFormat(lang, { month: "short" }).format(start).replace(".", "").toLocaleUpperCase(lang), cx + calW / 2, cy + 60);
  // binder rings
  for (const rx of [cx + 70, cx + calW - 70]) {
    ctx.fillStyle = pal.paper;
    ctx.beginPath(); ctx.arc(rx, cy + 18, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = p.dark ? "#C2B6D6" : "#6D6380";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(rx, cy + 22); ctx.lineTo(rx, cy - 22); ctx.stroke();
  }
  ctx.fillStyle = "#2E1649";
  ctx.font = `800 156px ${display}`;
  ctx.fillText(String(start.getDate()), cx + calW / 2, cy + 248);
  ctx.fillStyle = "#6D6380";
  ctx.font = `700 34px ${ui}`;
  const wd = new Intl.DateTimeFormat(lang, { weekday: "long" }).format(start);
  ctx.fillText(ellipsize(ctx, wd.charAt(0).toLocaleUpperCase(lang) + wd.slice(1), calW - 40), cx + calW / 2, cy + 296);

  // The plan, its time under the highlighter, how the vote went.
  ctx.textAlign = "left";
  let ty = cy + 8;
  ctx.fillStyle = pal.ink;
  ctx.font = `800 ${tsize}px ${display}`;
  for (const l of tlines) { ty += Math.round(tsize * 1.08); ctx.fillText(l, textX, ty); }
  const time = r.end !== undefined ? `${fmtTime(r.start!)}–${fmtTime(r.end)}` : fmtTime(r.start!);
  ctx.font = `700 40px ${ui}`;
  const tw = Math.min(ctx.measureText(time).width, textW);
  ty += 34;
  highlighter(ctx, textX, ty - 4, tw, 62, pal.lime, rnd);
  ctx.fillStyle = pal.onLime;
  ctx.fillText(ellipsize(ctx, time, textW), textX, ty + 42);
  ty += 56 + 58;
  ctx.fillStyle = pal.accent;
  ctx.font = `700 32px ${ui}`;
  for (const l of wrap(ctx, verdictLine(r), textW).slice(0, 2)) { ctx.fillText(l, textX, ty); ty += 40; }

  let y = cy + calH + 60;
  // Who's going: faces with names under them.
  if (people.length) {
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 14]);
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + inner, y); ctx.stroke();
    ctx.setLineDash([]);
    y += 62;
    ctx.fillStyle = pal.muted;
    ctx.font = `700 28px ${ui}`;
    ctx.fillText((plan.answered ? tr("Who’s going") : tr("Who picked it")).toLocaleUpperCase(lang), left, y);
    const slots = people.length + (extra > 0 ? 1 : 0);
    const step = Math.min(160, inner / Math.max(slots, 1));
    const fr = 50;
    const fy = y + 30 + fr;
    for (let i = 0; i < people.length; i++) {
      const fx = left + step * i + step / 2;
      faces[i](ctx, fx, fy, fr, pal.paper, `800 34px ${ui}`);
      ctx.fillStyle = pal.ink;
      ctx.font = `600 28px ${ui}`;
      ctx.textAlign = "center";
      const nm = people[i].id === p.me ? tr("You") : shownName(people[i].name, p.initialsOnly);
      ctx.fillText(ellipsize(ctx, nm, step - 12), fx, fy + fr + 46);
    }
    if (extra > 0) {
      const fx = left + step * people.length + step / 2;
      ctx.fillStyle = pal.rule;
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.ink;
      ctx.font = `800 34px ${ui}`;
      ctx.textAlign = "center";
      ctx.fillText(`+${extra}`, fx, fy + 12);
    }
    ctx.textAlign = "left";
    y += 206;
  }

  // The times it beat, kept as tally marks.
  if (others.length) {
    y += 40;
    ctx.fillStyle = pal.muted;
    ctx.font = `700 28px ${ui}`;
    ctx.fillText(tr("Also in the running").toLocaleUpperCase(lang), left, y);
    y += 8;
    const rows = [r.winner, ...others];
    for (const row of rows.slice(1)) {
      const mid = y + rowH / 2;
      const used = tally(ctx, left + inner, mid, row.count, pal.muted, rnd, `700 30px ${ui}`);
      ctx.textAlign = "left";
      ctx.fillStyle = pal.muted;
      ctx.font = `500 32px ${ui}`;
      ctx.fillText(ellipsize(ctx, row.label, inner - used - 36), left, mid + 11);
      y += rowH;
    }
  }

  stamp(ctx, left + inner - 140, cardY + 82, tr("It’s a plan").toLocaleUpperCase(lang), `800 40px ${display}`, pal.stamp, pal.paper, rnd);
  ctx.restore();

  if (!bare) signature(ctx, pal, ui, W, H - 62);
  return c;
}

/**
 * Story size (9:16) for Instagram and WhatsApp status: the same card, with a big
 * line above it in the app's display face.
 */
function signature(ctx: CanvasRenderingContext2D, pal: typeof PALETTE.light, ui: string, W: number, y: number) {
  ctx.fillStyle = pal.muted;
  ctx.font = `600 30px ${ui}`;
  ctx.textAlign = "center";
  ctx.fillText(tr("decided on wecanwhen.app"), W / 2, y);
}

/**
 * Story size (9:16) for Instagram and WhatsApp status: a big line in the app's
 * display face, the same card under it, the signature at the foot; centred as one.
 */
function toStory(card: HTMLCanvasElement, p: PollCardInput, line: string): HTMLCanvasElement {
  const W = 1080, H = 1920;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  backdrop(ctx, pal, W, H);
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  ctx.font = `800 112px ${display}`;
  const lines = wrap(ctx, line, W - 160).slice(0, 2);
  // The card canvas carries ~80 px of empty margin above and ~110 below its slip.
  const headH = lines.length * 120;
  const total = headH + card.height - 40;
  let y = Math.max(140, Math.round((H - total) / 2)) + 100;
  ctx.textAlign = "center";
  ctx.fillStyle = pal.ink;
  for (const l of lines) { ctx.fillText(l, W / 2, y); y += 120; }
  const top = y - 120 + 10;
  ctx.drawImage(card, 0, top);
  signature(ctx, pal, ui, W, Math.min(H - 80, top + card.height - 40));
  return c;
}

export async function drawPollCard(p: PollCardInput): Promise<HTMLCanvasElement> {
  const story = p.shape === "story";
  const card = p.plan && p.result.start !== undefined ? await drawPlanPage(p, p.plan, story) : await drawBallot(p, story);
  if (p.shape !== "story") return card;
  return toStory(card, p, p.plan ? tr("It’s a plan.") : tr("We decided."));
}

/** PNG of the card. */
export async function pollCardFile(p: PollCardInput): Promise<File> {
  const c = await drawPollCard(p);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  return new File([blob], p.shape === "story" ? "wecanwhen-decided-story.png" : "wecanwhen-decided.png", { type: "image/png" });
}


/** An open poll as a card to send with its vote link (WCW-153). */
export interface AskCardInput { question: string; options: string[]; space: string; dark: boolean }

/**
 * The open poll's card (WCW-153): the same paper slip, stamped "Your vote?", the
 * question large, every answer beside an empty box waiting for a tick, and a line
 * that says the link opens in the browser. Holds only the question and answers.
 */
export async function drawAskCard(p: AskCardInput): Promise<HTMLCanvasElement> {
  const W = 1080;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 36px ${ui}`)]);
  } catch {}
  const rnd = seeded(p.question + p.options.join("|"));
  const cardX = 72, cardW = W - 144, pad = 64;
  const left = cardX + pad, inner = cardW - pad * 2;
  const scratch = document.createElement("canvas").getContext("2d")!;
  let size = 104;
  let lines: string[] = [];
  for (; size >= 60; size -= 8) {
    scratch.font = `800 ${size}px ${display}`;
    lines = wrap(scratch, p.question.trim(), inner);
    if (lines.length <= 3 && lines.every((l) => scratch.measureText(l).width <= inner)) break;
  }
  if (lines.length > 3) { lines = lines.slice(0, 3); lines[2] = ellipsize(scratch, `${lines[2]}…`, inner); }
  lines = lines.map((l) => ellipsize(scratch, l, inner));
  const lineH = Math.round(size * 1.08);
  const shown = p.options.slice(0, 6);
  const more = p.options.length - shown.length;
  const rowH = 78;
  const top = 160;
  const cardH = top + lines.length * lineH + 40 + shown.length * rowH + (more > 0 ? 50 : 0) + 120;
  const H = Math.min(1350, Math.max(1080, cardH + 72 + 150));
  const cardY = Math.round((H - 110 - cardH) / 2) + 10;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  backdrop(ctx, pal, W, H);
  slip(ctx, pal, p.dark, W, cardX, cardY, cardW, cardH);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.muted;
  ctx.font = `600 32px ${ui}`;
  ctx.fillText(ellipsize(ctx, p.space, inner - 320), left, cardY + 96);

  let y = cardY + top;
  ctx.fillStyle = pal.ink;
  ctx.font = `800 ${size}px ${display}`;
  for (const l of lines) { y += lineH; ctx.fillText(l, left, y - Math.round(size * 0.12)); }
  y += 40;

  // Answers: an empty, hand-drawn box each, waiting for a tick.
  ctx.font = `600 38px ${ui}`;
  for (const label of shown) {
    const mid = y + rowH / 2;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(left + (rnd() - 0.5) * 2, mid - 21 + (rnd() - 0.5) * 2, 42, 42, 10);
    ctx.stroke();
    ctx.fillStyle = pal.ink;
    ctx.fillText(ellipsize(ctx, label, inner - 70), left + 70, mid + 13);
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(left + 70, y + rowH); ctx.lineTo(left + inner, y + rowH); ctx.stroke();
    y += rowH;
  }
  if (more > 0) {
    ctx.fillStyle = pal.muted;
    ctx.font = `500 30px ${ui}`;
    ctx.fillText(tr("+ {n} more", { n: more }), left + 70, y + 38);
    y += 50;
  }
  // The call to action, under a highlighter stroke.
  y += 50;
  ctx.font = `700 36px ${ui}`;
  const cta = ellipsize(ctx, tr("Tap the link to vote. No app needed."), inner);
  highlighter(ctx, left, y - 34, ctx.measureText(cta).width, 46, pal.lime, rnd);
  ctx.fillStyle = pal.onLime;
  ctx.fillText(cta, left, y);

  stamp(ctx, left + inner - 130, cardY + 86, tr("Your vote?").toLocaleUpperCase(formatLocale()), `800 40px ${display}`, pal.stamp, pal.paper, rnd);
  ctx.restore();

  ctx.fillStyle = pal.muted;
  ctx.font = `600 30px ${ui}`;
  ctx.textAlign = "center";
  ctx.fillText(tr("vote on wecanwhen.app"), W / 2, H - 62);
  return c;
}

/** PNG of the open poll's card. */
export async function askCardFile(p: AskCardInput): Promise<File> {
  const c = await drawAskCard(p);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  return new File([blob], "wecanwhen-vote.png", { type: "image/png" });
}

/** A month together as numbers (roadmap C1). No names: only the month and counts. */
export interface RecapCardInput { title: string; rows: { big: string; label: string }[]; foot: string; dark: boolean }

/**
 * The monthly recap card (roadmap C1): the same paper slip, the month as a heading, three
 * or four big numbers with what they count, and a kind line under a highlighter stroke.
 */
export async function drawRecapCard(p: RecapCardInput): Promise<HTMLCanvasElement> {
  const W = 1080, H = 1350;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 36px ${ui}`)]);
  } catch {}
  const rnd = seeded(p.title + p.rows.map((r) => r.big).join("|"));
  const cardX = 72, cardW = W - 144, pad = 64;
  const left = cardX + pad, inner = cardW - pad * 2;
  const rowH = 168;
  const cardH = 250 + p.rows.length * rowH + 130;
  const cardY = Math.round((H - 110 - cardH) / 2) + 10;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  backdrop(ctx, pal, W, H);
  slip(ctx, pal, p.dark, W, cardX, cardY, cardW, cardH);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.ink;
  ctx.font = `800 76px ${display}`;
  const head = wrap(ctx, p.title, inner - 200).slice(0, 2).map((l) => ellipsize(ctx, l, inner - 200));
  let y = cardY + 140;
  for (const l of head) { ctx.fillText(l, left, y); y += 84; }
  y = cardY + 250;
  for (const r of p.rows) {
    ctx.fillStyle = pal.accent;
    ctx.font = `800 120px ${display}`;
    ctx.fillText(r.big, left, y + 110);
    const bw = ctx.measureText(r.big).width;
    ctx.fillStyle = pal.ink;
    ctx.font = `600 40px ${ui}`;
    ctx.fillText(ellipsize(ctx, r.label, inner - bw - 36), left + bw + 36, y + 106);
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(left, y + rowH - 12); ctx.lineTo(left + inner, y + rowH - 12); ctx.stroke();
    y += rowH;
  }
  y += 70;
  ctx.font = `700 36px ${ui}`;
  const foot = ellipsize(ctx, p.foot, inner);
  highlighter(ctx, left, y - 34, ctx.measureText(foot).width, 46, pal.lime, rnd);
  ctx.fillStyle = pal.onLime;
  ctx.fillText(foot, left, y);
  stamp(ctx, left + inner - 110, cardY + 96, tr("Kept").toLocaleUpperCase(formatLocale()), `800 40px ${display}`, pal.stamp, pal.paper, rnd);
  ctx.restore();
  ctx.fillStyle = pal.muted;
  ctx.font = `600 30px ${ui}`;
  ctx.textAlign = "center";
  ctx.fillText("wecanwhen.app", W / 2, H - 62);
  return c;
}

/** PNG of the monthly recap card. */
export async function recapCardFile(p: RecapCardInput): Promise<File> {
  const c = await drawRecapCard(p);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  return new File([blob], "wecanwhen-month.png", { type: "image/png" });
}
