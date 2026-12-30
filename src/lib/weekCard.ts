"use client";
/**
 * A week as a picture to share (WCW-262): the rota on the fridge. A sheet held by two magnets, the shifts between us kept as
 * tally marks, somebody's busy hours hatched in pencil, a highlighter over the hours when everybody is free, and a pen ring
 * round the days with a plan. Drawn on this device (canvas -> PNG), nothing is uploaded. What is on it, and what never is,
 * is decided in ./weekPicture.ts; its words are in ./weekCardText.ts.
 */
import { BRAND_MARK_RATIO, brandMarkSrc } from "./brandMark";
import { backdrop, cardFile, ellipsize, highlighter, loadImage, PALETTE, seeded, slip, tally, type CardPalette } from "./cardPaper";
import { fmtWeekdayShort } from "./dates";
import { tr } from "./i18n";
import { cardFonts, fontOf } from "./togetherCard";
import { bigLine, namesOf, shiftWord, titlesOn, weekFileName, weekRange } from "./weekCardText";
import type { Stretch, WeekPicture } from "./weekPicture";

export interface WeekCard {
  week: WeekPicture;
  /** The plans whose titles are written on it, by id. */
  written: string[];
  dark: boolean;
  shape: "post" | "story";
}

/** More titles than this would leave no room for the week itself. */
export const MAX_WRITTEN = 4;

type Ctx = CanvasRenderingContext2D;
const W = 1080, CARD_X = 72, CARD_W = W - 2 * CARD_X, PAD = 60, LEFT = CARD_X + PAD, INNER = CARD_W - 2 * PAD;
/** Left of the columns: the sun at noon, the moon at midnight. */
const AXIS = 44, COL = (INNER - AXIS) / 7, GAP = 10;
const FOOT = 150, PLAN_ROW = 54;
/** Less than this and the hours of the week can't be read any more: titles give way first. */
const LEAST_HOURS = 170;
/** A story has the phone's own bars over its top and its foot. */
const ROOM = { post: { top: 40, end: 1350 - 28 }, story: { top: 270, end: 1560 } };

const EXTRA = {
  light: { planned: "#FFC9B8", unsure: "#CDBFD6", pencil: "#8E74D8", column: "#F7F2F8", edge: "#BCCB55", lilac: "#B48FF4", coral: "#F9A3A8" },
  dark: { planned: "#FFB49E", unsure: "#6D5A80", pencil: "#A98BF7", column: "#30233F", edge: "#E6F29A", lilac: "#B48FF4", coral: "#F9A3A8" },
};

/** Hatched with a pencil: slanted strokes that don't quite end on the line. */
function pencil(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, rnd: () => number) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.clip();
  ctx.globalAlpha *= 0.2;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha *= 4;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let at = -w * 0.7; at < h; at += 15) {
    ctx.lineWidth = 3.5 + rnd() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 2 + rnd() * 5, y + at + w * 0.7 + rnd() * 4);
    ctx.quadraticCurveTo(x + w / 2, y + at + w * 0.35 + (rnd() - 0.5) * 7, x + w - 2 - rnd() * 5, y + at + rnd() * 4);
    ctx.stroke();
  }
  ctx.restore();
}

/** One pull of the highlighter: straight sides, uneven ends. */
function marker(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, edge: string, rnd: () => number) {
  const wob = Math.min(7, h / 5), a = rnd() * wob, b = rnd() * wob, c = rnd() * wob, d = rnd() * wob;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + a);
  ctx.quadraticCurveTo(x + w / 2, y - wob / 2 + b, x + w, y + b);
  ctx.lineTo(x + w, y + h - c);
  ctx.quadraticCurveTo(x + w / 2, y + h + wob / 2 - d, x, y + h - d);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

/** A ring drawn by hand: it goes round a little more than once and doesn't meet itself. */
function ring(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, rnd: () => number) {
  const start = -2.3 + rnd() * 0.4, turns = Math.PI * 2 + 0.5, lean = (rnd() - 0.5) * 0.16;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(lean);
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = start + (turns * i) / 40, r = 0.94 + (0.12 * i) / 40;
    ctx.lineTo(Math.cos(t) * rx * r, Math.sin(t) * ry * r);
  }
  ctx.stroke();
  ctx.restore();
}

function sun(ctx: Ctx, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 8; i++) {
    const t = (i * Math.PI) / 4;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(t) * 12, cy + Math.sin(t) * 12); ctx.lineTo(cx + Math.cos(t) * 15.5, cy + Math.sin(t) * 15.5); ctx.stroke();
  }
  ctx.restore();
}

/** A crescent: a round moon with the shadow of another laid over its upper right. */
function moon(ctx: Ctx, cx: number, cy: number, color: string) {
  const R = 14, r = 12, d = 8, to = -0.7; // both radii, how far apart, which way the shadow lies
  const out = Math.acos((R * R + d * d - r * r) / (2 * R * d)), inn = Math.PI - Math.acos((r * r + d * d - R * R) / (2 * r * d));
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, R, to + out, to - out + Math.PI * 2);
  ctx.arc(cx + Math.cos(to) * d, cy + Math.sin(to) * d, r, to - inn, to + inn, true);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A round magnet that holds the sheet. */
function magnet(ctx: Ctx, cx: number, cy: number, color: string) {
  ctx.save();
  ctx.shadowColor = "rgba(46,22,73,0.35)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 7;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(cx, cy, 25, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(cx, cy, 17, Math.PI * 1.08, Math.PI * 1.55); ctx.stroke();
  ctx.restore();
}

/** In two lines as even as they come: "Mon, Tue, Wed," over "Thu and Fri", not one day left alone. */
function halves(ctx: Ctx, text: string): string[] {
  const words = text.split(" "), wide = (l: string[]) => Math.max(...l.map((x) => ctx.measureText(x).width));
  const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  return ways.length ? ways.reduce((a, b) => (wide(b) < wide(a) ? b : a)) : [text];
}

/** The largest letters in which it stands on one line, or on two once it would be smaller than `two`. */
function fit(ctx: Ctx, font: string, texts: string[], max: number, sizes: { from: number; two: number; to: number }): { size: number; lines: string[] } {
  for (const text of texts) for (let size = sizes.from; size >= sizes.two; size -= 4) {
    ctx.font = `800 ${size}px ${font}`;
    if (ctx.measureText(text).width <= max) return { size, lines: [text] };
  }
  const text = texts[texts.length - 1];
  for (let size = sizes.two; ; size -= 4) {
    ctx.font = `800 ${size}px ${font}`;
    const lines = halves(ctx, text);
    if (lines.every((l) => ctx.measureText(l).width <= max) || size <= sizes.to) return { size, lines };
  }
}

export async function drawWeek({ week, written, dark, shape }: WeekCard): Promise<{ canvas: HTMLCanvasElement; named: string[] }> {
  const pal: CardPalette = dark ? PALETTE.dark : PALETTE.light, own = dark ? EXTRA.dark : EXTRA.light;
  const display = fontOf("--font-display"), ui = fontOf("--font-ui");
  const big = bigLine(week);
  const texts = {
    title: tr("Our week"), dates: weekRange(week), label: big?.label ?? "", busy: tr("Somebody’s busy"), free: tr("Free together"), plan: tr("A plan"), unsure: tr("Not sure yet"), ask: tr("When are you all free?"),
  };
  const plans = titlesOn(week.plans, written, Infinity);
  const day = (col: number) => ({ name: fmtWeekdayShort(week.days[col]), date: String(+week.days[col].slice(8)) });
  // The letters that will be drawn, so that a font that comes in parts brings the ones for this language too.
  const all = [...Object.values(texts), ...week.shifts.map((x) => shiftWord(x.kind, x.count)), ...(big ? [namesOf(week, big.days, "long"), namesOf(week, big.days, "short")] : []), ...week.days.map((_, c) => day(c).name), ...plans.map((p) => p.title), "0123456789…+"].join(" ");
  await cardFonts([`800 64px ${display}`, `600 36px ${ui}`, `700 36px ${ui}`, `800 36px ${ui}`], all);
  const mark = await loadImage(brandMarkSrc());
  if (!mark) throw new Error("The mark can't be drawn."); // it doesn't leave without it

  const scratch = document.createElement("canvas").getContext("2d")!;
  const rnd = seeded(week.days[0] + week.plans.length + week.busy.length);
  const head = big && fit(scratch, display, big.days.length <= 2 ? [namesOf(week, big.days, "long"), namesOf(week, big.days, "short")] : [namesOf(week, big.days, "short")], INNER - 16, { from: 92, two: 68, to: 48 });
  const headLine = head ? Math.round(head.size * 1.16) : 0;
  const hasHours = week.busy.length > 0 || week.free.length > 0;

  // From the top of the sheet to its foot; the hours take what the rest leaves.
  const { top, end } = ROOM[shape], room = end - top - FOOT - 44;
  const tallyRows = Math.ceil(week.shifts.length / 3), tallyRow = tallyRows > 1 ? 100 : 112;
  const h = { title: 122, shifts: tallyRows ? 26 + tallyRows * tallyRow : 0, big: head ? 52 + head.lines.length * headLine + 30 : 8, days: 104, legend: 60, end: 40 };
  const bare = Object.values(h).reduce((a, b) => a + b, 0);
  const listed = (n: number) => (plans.length ? 12 + (n + (plans.length > n ? 1 : 0)) * PLAN_ROW : 0);
  let show = Math.min(plans.length, MAX_WRITTEN);
  while (hasHours && show > 1 && room - bare - listed(show) < LEAST_HOURS) show--;
  const rows = titlesOn(week.plans, written, show), more = plans.length - show, fixed = bare + listed(show);
  const hours = hasHours ? Math.min(560, room - fixed) : 0;
  const cardH = fixed + hours;
  const H = shape === "story" ? 1920 : Math.max(1080, Math.min(1350, cardH + top + FOOT + 72));
  const spare = shape === "story" ? end - top - FOOT - 44 - cardH : H - top - 28 - FOOT - 44 - cardH;
  const cardY = top + 34 + Math.max(0, Math.round(spare / 2));

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  backdrop(ctx, pal, W, H);
  slip(ctx, pal, dark, W, CARD_X, cardY, CARD_W, cardH);
  ctx.textBaseline = "alphabetic";

  // Our week, and which one.
  let y = cardY + 98;
  ctx.textAlign = "right";
  ctx.fillStyle = pal.muted;
  ctx.font = `600 36px ${ui}`;
  ctx.fillText(texts.dates, LEFT + INNER, y);
  const datesW = ctx.measureText(texts.dates).width;
  ctx.textAlign = "left";
  ctx.fillStyle = pal.ink;
  ctx.font = `800 56px ${display}`;
  ctx.fillText(ellipsize(ctx, texts.title, INNER - datesW - 30), LEFT, y);
  y = cardY + h.title;

  // The shifts between us, as somebody keeps count.
  if (tallyRows) {
    const marks = week.shifts.map(({ count }) => tally(scratch, 0, 0, count, pal.accent, () => 0.5, `800 40px ${ui}`));
    // Three columns: even ones, unless a word is too long for its own ("Popołudniowe zmiany"); then each is as wide as its words.
    let size = 33, cols: number[];
    do {
      ctx.font = `600 ${--size}px ${ui}`;
      cols = [0, 1, 2].map((c) => Math.max(0, ...week.shifts.flatMap((x, i) => (i % 3 === c ? [marks[i], ctx.measureText(shiftWord(x.kind, x.count)).width] : []))));
    } while (size > 24 && cols[0] + cols[1] + cols[2] + 2 * 36 > INNER);
    const isEven = cols.every((w) => w <= INNER / 3 - 18), gap = (INNER - cols[0] - cols[1] - cols[2]) / 2;
    week.shifts.forEach(({ kind, count }, i) => {
      const k = i % 3, x = LEFT + (isEven ? (k * INNER) / 3 : cols.slice(0, k).reduce((sum, w) => sum + w + gap, 0)), at = y + Math.floor(i / 3) * tallyRow;
      tally(ctx, x + marks[i], at + 28, count, pal.accent, rnd, `800 40px ${ui}`);
      ctx.fillStyle = pal.ink;
      ctx.font = `600 ${size}px ${ui}`;
      ctx.fillText(ellipsize(ctx, shiftWord(kind, count), cols[k] + 1), x, at + 88);
    });
    y += h.shifts;
  }

  // What is left for us.
  if (big && head) {
    ctx.fillStyle = pal.muted;
    ctx.font = `700 38px ${ui}`;
    ctx.fillText(big.label, LEFT, y + 32);
    let at = y + 52;
    for (const line of head.lines) {
      ctx.font = `800 ${head.size}px ${display}`;
      // Down past the tail of a y, which is as dark as the paper at night. Lime is free time and nothing else: plans have their pen's colour.
      highlighter(ctx, LEFT + 4, at - headLine * 0.14, ctx.measureText(line).width, headLine * 1.27, big.isFree ? pal.lime : own.planned, rnd);
      ctx.fillStyle = pal.onLime;
      ctx.fillText(line, LEFT + 4, at + headLine * 0.8);
      at += headLine;
    }
  }
  y += h.big;

  // The seven days. What is over steps back.
  const x0 = LEFT + AXIS, planned = new Set(week.days.flatMap((_, c) => (week.plans.some((p) => p.col <= c && c <= p.last) ? [c] : []))), table = y + h.days;
  // What is over steps back, its day less than its hours: it still has to be read. A week that is over as a whole stays as it was.
  const isPast = (col: number) => week.over < 7 && col < week.over, faded = (col: number) => (isPast(col) ? 0.38 : 1);
  week.days.forEach((_, col) => {
    const cx = x0 + col * COL + COL / 2, { name, date } = day(col);
    ctx.globalAlpha = isPast(col) ? 0.72 : 1;
    ctx.textAlign = "center";
    ctx.fillStyle = pal.muted;
    ctx.font = `600 30px ${ui}`;
    ctx.fillText(ellipsize(ctx, name, COL - 4), cx, y + 22);
    ctx.fillStyle = pal.ink;
    ctx.font = `800 38px ${ui}`;
    ctx.fillText(date, cx, y + 78);
    if (planned.has(col)) ring(ctx, cx, y + 65, 38, 27, pal.stamp, rnd);
  });
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";

  if (hasHours) {
    const box = (s: Stretch) => ({ x: x0 + s.col * COL + GAP / 2, y: table + s.from * hours, w: COL - GAP, h: (s.to - s.from) * hours });
    for (let col = 0; col < 7; col++) {
      ctx.globalAlpha = faded(col);
      ctx.fillStyle = own.column;
      ctx.beginPath(); ctx.roundRect(x0 + col * COL + GAP / 2, table, COL - GAP, hours, 14); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Noon and midnight.
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 10]);
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.55;
    for (const part of [0.25, 0.75]) { ctx.beginPath(); ctx.moveTo(x0, table + part * hours); ctx.lineTo(LEFT + INNER, table + part * hours); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    sun(ctx, LEFT + 16, table + 0.25 * hours, pal.muted);
    moon(ctx, LEFT + 16, table + 0.75 * hours, pal.muted);
    for (const s of week.busy) { const b = box(s); ctx.globalAlpha = faded(s.col); pencil(ctx, b.x, b.y, b.w, Math.max(8, b.h), own.pencil, rnd); }
    for (const s of week.free) { const b = box(s); ctx.globalAlpha = faded(s.col); marker(ctx, b.x + 1, b.y, b.w - 2, b.h, pal.lime, own.edge, rnd); }
    ctx.globalAlpha = 1;
  }

  // What the marks mean.
  y = table + hours + 20;
  const marks = [
    ...(week.busy.length ? [{ text: texts.busy, draw: (x: number) => pencil(ctx, x, y + 4, 40, 28, own.pencil, rnd) }] : []),
    ...(week.free.length ? [{ text: texts.free, draw: (x: number) => marker(ctx, x, y + 4, 40, 28, pal.lime, own.edge, rnd) }] : []),
    // Nobody is free there as far as we know, and nobody is busy either. Left without a word it is taken for free.
    ...(hasHours && !week.free.length ? [{ text: texts.unsure, draw: (x: number) => { ctx.fillStyle = own.column; ctx.strokeStyle = own.unsure; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1, y + 5, 38, 26, 7); ctx.fill(); ctx.stroke(); } }] : []),
    ...(planned.size ? [{ text: texts.plan, draw: (x: number) => ring(ctx, x + 20, y + 18, 19, 13, pal.stamp, rnd) }] : []),
  ];
  let small = 30;
  const wide = () => { ctx.font = `600 ${small}px ${ui}`; return marks.reduce((n, m) => n + 52 + ctx.measureText(m.text).width + 34, -34); };
  while (wide() > INNER && small > 22) small -= 1;
  let x = LEFT;
  for (const m of marks) {
    m.draw(x);
    ctx.fillStyle = pal.muted;
    ctx.font = `600 ${small}px ${ui}`;
    ctx.fillText(m.text, x + 52, y + 29);
    x += 52 + ctx.measureText(m.text).width + 34;
  }
  y = table + hours + h.legend + 12;

  // The plans that were picked to be written on it.
  ctx.font = `800 36px ${ui}`;
  const dayW = Math.max(0, ...rows.map((p) => ctx.measureText(`${day(p.col).name} ${day(p.col).date}`).width));
  for (const p of rows) {
    ctx.fillStyle = pal.stamp;
    ctx.font = `800 36px ${ui}`;
    ctx.fillText(`${day(p.col).name} ${day(p.col).date}`, LEFT, y + 38);
    ctx.fillStyle = pal.ink;
    ctx.font = `700 38px ${ui}`;
    ctx.fillText(ellipsize(ctx, p.title, INNER - dayW - 28), LEFT + dayW + 28, y + 38);
    y += PLAN_ROW;
  }
  if (more > 0) {
    ctx.fillStyle = pal.muted;
    ctx.font = `600 32px ${ui}`;
    ctx.fillText(tr("+ {n} more", { n: more }), LEFT, y + 36);
  }
  magnet(ctx, CARD_X + 74, cardY + 4, own.lilac);
  magnet(ctx, CARD_X + CARD_W - 74, cardY + 4, own.coral);
  ctx.restore();

  // Whose picture it is: the mark as it is, the question, and where the answer is.
  const markH = 88, markW = markH * BRAND_MARK_RATIO, footY = cardY + cardH + 44;
  ctx.font = `800 54px ${display}`;
  const site = ctx.measureText("wecanwhen.app").width;
  ctx.font = `600 34px ${ui}`;
  const lockup = markW + 26 + Math.max(site, ctx.measureText(texts.ask).width), fx = (W - lockup) / 2;
  ctx.drawImage(mark, fx, footY + 10, markW, markH);
  ctx.fillStyle = pal.muted;
  ctx.fillText(texts.ask, fx + markW + 26, footY + 38);
  ctx.fillStyle = pal.ink;
  ctx.font = `800 54px ${display}`;
  ctx.fillText("wecanwhen.app", fx + markW + 26, footY + 94);
  return { canvas: c, named: rows.map((p) => p.id) };
}

/** The picture, and the plans that are named on it: not every title that was picked may find room. */
export async function weekCardFile(card: WeekCard): Promise<{ file: File; named: string[] }> {
  const { canvas, named } = await drawWeek(card);
  return { file: await cardFile(canvas, weekFileName(card.week)), named };
}
