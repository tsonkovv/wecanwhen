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
import { backdrop, cardFile, ellipsize, face, highlighter, PALETTE, seeded, signature, slip, stamp, tally } from "./cardPaper";
import { fmtTime } from "./dates";
import { formatLocale, tr } from "./i18n";
import type { PollResult } from "./domain/pollResult";
import { drawPlanPage } from "./planCard";
import { pickedLine, verdictLine, type CardPerson } from "./pollCardText";
import { fontOf, wrap } from "./togetherCard";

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

  if (!bare) signature(ctx, pal, ui, W, H - 62, tr("decided on wecanwhen.app"));
  return c;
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
  signature(ctx, pal, ui, W, Math.min(H - 80, top + card.height - 40), tr("decided on wecanwhen.app"));
  return c;
}

export async function drawPollCard(p: PollCardInput): Promise<HTMLCanvasElement> {
  const story = p.shape === "story";
  const { result: r, plan } = p;
  const card = plan && r.start !== undefined
    ? await drawPlanPage({ ...p, seed: r.question + r.winner.id + "plan", title: plan.title, start: r.start, end: r.end, line: verdictLine(r), people: plan.going, answered: plan.answered,
        others: r.rows.filter((x) => !x.isWinner).slice(0, 3), stamp: tr("It’s a plan"), foot: tr("decided on wecanwhen.app") }, story)
    : await drawBallot(p, story);
  if (p.shape !== "story") return card;
  return toStory(card, p, p.plan ? tr("It’s a plan.") : tr("We decided."));
}

/** PNG of the card. */
export async function pollCardFile(p: PollCardInput): Promise<File> {
  return cardFile(await drawPollCard(p), p.plan?.title ?? p.result.question);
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
  return cardFile(await drawAskCard(p), p.question);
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
  return cardFile(await drawRecapCard(p), p.title);
}
