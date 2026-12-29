"use client";
/**
 * The plan's card (WCW-055, WCW-256): the invitation the plan is in the app, as a picture for the chat. A tear-off
 * calendar page (month band with binder rings, the day's number, the weekday), the plan and its time under a
 * highlighter stroke beside it, and under the tear line the faces and names of who's going. Stamped "It's a plan", or
 * "Invitation" while somebody it is for hasn't said whether they are coming.
 * A date poll that became a plan is the same card, with the times it beat as tally marks (WCW-146).
 *
 * Drawn on this device (canvas -> PNG), nothing is uploaded. Holds only what the plan holds.
 */
import { backdrop, cardFile, DOT_OF, ellipsize, face, highlighter, PALETTE, seeded, signature, slip, stamp, tally, type CardFace } from "./cardPaper";
import { fmtDayShort, fmtDayTime, fmtTime, isoFromMs, isPastNight, stampParts } from "./dates";
import type { FaceHue } from "./domain/faceHue";
import { formatLocale, tr } from "./i18n";
import { shownName } from "./pollCardText";
import { fontOf, wrap } from "./togetherCard";

export interface PlanPage {
  /** The same seed draws the same wobbles and specks. */
  seed: string;
  title: string;
  start: number;
  end?: number;
  allDay?: boolean;
  space: string;
  /** One line under the time: how the vote went, or the question to whoever gets the card. */
  line?: string;
  /** Who said Going; or before anyone answered (`answered` false), who picked this time in the poll. */
  people: (CardFace & { hue?: FaceHue })[];
  answered: boolean;
  /** The times it beat in the poll. */
  others?: { label: string; count: number }[];
  /** The rubber stamp's word. */
  stamp: string;
  /** Where it was made, at its foot. */
  foot: string;
  dark: boolean;
  initialsOnly: boolean;
}

/** `bare`: the slip alone, for the tall story picture that has its own backdrop and signature. */
export async function drawPlanPage(p: PlanPage, bare = false): Promise<HTMLCanvasElement> {
  const W = 1080;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 36px ${ui}`), document.fonts.load(`700 36px ${ui}`)]);
  } catch {}
  const rnd = seeded(p.seed);
  const lang = formatLocale();
  const start = new Date(p.start);
  const people = p.people.slice(0, 5);
  const extra = p.people.length - people.length;
  const faces = await Promise.all(people.map((x, i) => face(x, x.hue ? DOT_OF[x.hue] : i)));
  const others = p.others ?? [];

  const cardX = 72, cardW = W - 144, pad = 64;
  const left = cardX + pad, inner = cardW - pad * 2;
  const calW = 280, calH = 320;
  const textX = left + calW + 48, textW = left + inner - textX;
  const scratch = document.createElement("canvas").getContext("2d")!;
  scratch.font = `700 32px ${ui}`;
  // Nobody has said Going yet: the question stands under the tear line instead, large.
  const asks = !people.length && p.line;
  const says = p.line && !asks ? wrap(scratch, p.line, textW).slice(0, 2) : [];
  // The title leaves room for its time and the line under it, clear of the tear line.
  const titleH = calH + (says.length ? 30 - 116 - says.length * 40 : -80);
  let tsize = 64;
  let tlines: string[] = [];
  for (; tsize >= 44; tsize -= 4) {
    scratch.font = `800 ${tsize}px ${display}`;
    tlines = wrap(scratch, p.title, textW);
    if (tlines.length <= 3 && tlines.length * tsize * 1.08 <= titleH && tlines.every((l) => scratch.measureText(l).width <= textW)) break;
  }
  if (tlines.length > 3) { tlines = tlines.slice(0, 3); tlines[2] = ellipsize(scratch, `${tlines[2]}…`, textW); }
  tlines = tlines.map((l) => ellipsize(scratch, l, textW));

  const top = 150;
  const whoH = people.length ? 62 + 206 : asks ? 62 + 84 : 0; // tear line to heading, faces, names
  const rowH = 62;
  const cardH = top + calH + 60 + whoH + (others.length ? 40 + others.length * rowH : 0) + 56;
  const H = Math.min(1350, Math.max(1080, cardH + 72 + 150));
  const cardY = Math.round((H - 110 - cardH) / 2) + 10;
  const tearY = cardY + top + calH + 60;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  if (!bare) backdrop(ctx, pal, W, H);
  // Two half-moons cut out where it would tear, like the invitation in the app.
  const notched = () => {
    const x = cardX, y = cardY, w = cardW, h = cardH, r = 44, n = 24;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arc(x + w, tearY, n, -Math.PI / 2, Math.PI / 2, true);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arc(x, tearY, n, Math.PI / 2, -Math.PI / 2, true);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  slip(ctx, pal, p.dark, W, cardX, cardY, cardW, cardH, whoH ? notched : undefined);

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
  ctx.fillText(stampParts(p.start).month.toLocaleUpperCase(lang), cx + calW / 2, cy + 60);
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

  // The plan, its time under the highlighter, and its line.
  ctx.textAlign = "left";
  let ty = cy + 8;
  ctx.fillStyle = pal.ink;
  ctx.font = `800 ${tsize}px ${display}`;
  for (const l of tlines) { ty += Math.round(tsize * 1.08); ctx.fillText(l, textX, ty); }
  const till = p.end === undefined ? "" : `–${isoFromMs(p.start) !== isoFromMs(p.end) && isPastNight(p.start, p.end) ? fmtDayTime(p.end, p.start) : fmtTime(p.end)}`;
  const time = p.allDay ? tr("All day") : `${fmtTime(p.start)}${till}`;
  ctx.font = `700 40px ${ui}`;
  const tw = Math.min(ctx.measureText(time).width, textW);
  ty += 34;
  highlighter(ctx, textX, ty - 4, tw, 62, pal.lime, rnd);
  ctx.fillStyle = pal.onLime;
  ctx.fillText(ellipsize(ctx, time, textW), textX, ty + 42);
  if (says.length) {
    ty += 56 + 58;
    ctx.fillStyle = pal.accent;
    ctx.font = `700 32px ${ui}`;
    for (const l of says) { ctx.fillText(l, textX, ty); ty += 40; }
  }

  let y = tearY;
  if (whoH) {
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = 4;
    ctx.setLineDash([2, 16]);
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cardX + 50, y); ctx.lineTo(cardX + cardW - 50, y); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (asks) {
    ctx.fillStyle = pal.accent;
    ctx.font = `800 56px ${display}`;
    ctx.fillText(ellipsize(ctx, p.line!, inner), left, y + 62 + 34);
    y += whoH;
  }
  // Who's going: faces with names under them.
  if (people.length) {
    y += 62;
    ctx.fillStyle = pal.muted;
    ctx.font = `700 28px ${ui}`;
    ctx.fillText((p.answered ? tr("Who’s going") : tr("Who picked it")).toLocaleUpperCase(lang), left, y);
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
      // The sender by name too: "You" is whoever reads it.
      ctx.fillText(ellipsize(ctx, shownName(people[i].name, p.initialsOnly), step - 12), fx, fy + fr + 46);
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
    for (const row of others) {
      const mid = y + rowH / 2;
      const used = tally(ctx, left + inner, mid, row.count, pal.muted, rnd, `700 30px ${ui}`);
      ctx.textAlign = "left";
      ctx.fillStyle = pal.muted;
      ctx.font = `500 32px ${ui}`;
      ctx.fillText(ellipsize(ctx, row.label, inner - used - 36), left, mid + 11);
      y += rowH;
    }
  }

  stamp(ctx, left + inner - 140, cardY + 82, p.stamp.toLocaleUpperCase(lang), `800 40px ${display}`, pal.stamp, pal.paper, rnd);
  ctx.restore();

  if (!bare) signature(ctx, pal, ui, W, H - 62, p.foot);
  return c;
}

/** PNG of a plan's card, called after the plan and its day. */
export async function planCardFile(p: Omit<PlanPage, "seed" | "foot">): Promise<File> {
  const c = await drawPlanPage({ ...p, seed: `${p.title}${p.start}`, foot: tr("planned on wecanwhen.app") });
  return cardFile(c, `${p.title}, ${fmtDayShort(p.start)}`);
}
