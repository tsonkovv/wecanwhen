"use client";
/**
 * A split bill as a mini receipt to drop in the chat (WCW-228), the one the website shows: what it
 * was and what it came to, a tear line, then each person's part with an arrow to whoever gets it,
 * on paper cut off at the bottom like a till's. Between two people the amount rides on an arrow
 * from face to face; one bill for more people gets a row each, and the paper grows so nobody is
 * left off. Drawn on this device (canvas -> PNG), nothing is uploaded.
 */
import { billAmount, billLine, nameOn, shorterNames, shownParts, type BillPeople } from "./billText";
import { backdrop, DOT_OF, ellipsize, face, PALETTE, seeded, signature, slip, stroke } from "./cardPaper";
import { atLocal, fmtDayShort, todayISO } from "./dates";
import type { Bill } from "./domain/bill";
import { tr } from "./i18n";
import { fontOf, wrap } from "./togetherCard";

export interface BillCardInput { bill: Bill; space: string; people: BillPeople; dark: boolean; initialsOnly: boolean }

/** A hand-drawn arrow to the right, its tip at `x2`. */
function arrow(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, head: number, color: string, width: number, rnd: () => number) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const tilt = (rnd() - 0.5) * 4;
  stroke(ctx, x1, y + tilt, x2, y, rnd);
  ctx.beginPath();
  ctx.moveTo(x2 - head, y - head * 0.72);
  ctx.lineTo(x2, y);
  ctx.lineTo(x2 - head * 0.9, y + head * 0.78);
  ctx.stroke();
  ctx.restore();
}

export async function drawBillCard(p: BillCardInput): Promise<HTMLCanvasElement> {
  const { bill } = p;
  const W = 1080;
  const pal = p.dark ? PALETTE.dark : PALETTE.light;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  try {
    await Promise.all([document.fonts.load(`800 96px ${display}`), document.fonts.load(`600 36px ${ui}`), document.fonts.load(`700 36px ${ui}`)]);
  } catch {}
  const rnd = seeded(bill.title + bill.rows.map((r) => r.from + r.amountMinor).join("|"));
  // Everyone in the colour they have in the app.
  const ids = [...new Set([...(bill.paidBy ? [bill.paidBy] : []), ...bill.rows.flatMap((r) => [r.to, r.from])])];
  const faces = new Map(await Promise.all(ids.map(async (id, i) => {
    const { avatar, hue } = p.people[id] ?? {};
    return [id, await face({ name: nameOn(p.people, id, false), avatar }, hue ? DOT_OF[hue] : i)] as const;
  })));
  const parts = shownParts(bill, p.people, p.initialsOnly);

  // Measure first: the paper is as long as the bill needs.
  const x = 120, w = W - 240, pad = 64;
  const left = x + pad, inner = w - pad * 2, right = left + inner;
  const m = document.createElement("canvas").getContext("2d")!;
  const fit = (text: string, weight: number, font: string, from: number, to: number, room: number) => {
    let size = from;
    for (; size > to; size -= 4) { m.font = `${weight} ${size}px ${font}`; if (m.measureText(text).width <= room) break; }
    m.font = `${weight} ${size}px ${font}`;
    return size;
  };
  let size = 80, lines: string[] = [];
  for (; size >= 56; size -= 6) {
    m.font = `800 ${size}px ${display}`;
    lines = wrap(m, bill.title.trim(), inner);
    if (lines.length === 1 || (size <= 64 && lines.length === 2)) break;
  }
  if (lines.length > 2) lines = [lines[0], ellipsize(m, lines.slice(1).join(" "), inner)];
  lines = lines.map((l) => ellipsize(m, l, inner));
  const lineH = Math.round(size * 1.1);
  const total = bill.totalMinor === undefined ? "" : billAmount(bill, bill.totalMinor);
  const totalSize = total ? fit(total, 800, display, 128, 72, inner) : 0;
  // One bill for several people is a list under one payer. Otherwise every line has its own two people.
  const isList = !!bill.paidBy && bill.rows.length > 1;
  const own = isList && bill.ownMinor > 0;
  const count = bill.rows.length + (own ? 1 : 0);
  const rowH = isList ? (count > 8 ? 76 : 92) : bill.rows.length > 1 ? 176 : 212;
  const head = 104 + lines.length * lineH + (total ? totalSize + 14 : 0) + (bill.paidBy ? 58 : 4);
  const h = head + 40 + (isList ? 40 : 38) + count * rowH + 40;
  const scallops = 14, r = w / scallops / 2;
  const top = 84;
  const H = Math.round(top + h + r + 134);

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  backdrop(ctx, pal, W, H);
  slip(ctx, pal, p.dark, W, x, top, w, h, () => {
    ctx.moveTo(x, top + h);
    ctx.lineTo(x, top + 40);
    ctx.arcTo(x, top, x + 40, top, 40);
    ctx.lineTo(x + w - 40, top);
    ctx.arcTo(x + w, top, x + w, top + 40, 40);
    ctx.lineTo(x + w, top + h);
    for (let i = scallops - 1; i >= 0; i--) ctx.arc(x + r * (2 * i + 1), top + h, r, 0, Math.PI);
    ctx.closePath();
  });

  // What is quiet: where and when. A whole space's receipt has the space as its title, so it says what it is for.
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = pal.muted;
  ctx.font = `600 30px ${ui}`;
  const day = fmtDayShort(atLocal(bill.date ?? todayISO(), "12:00"));
  ctx.textAlign = "right";
  ctx.fillText(day, right, top + 82);
  ctx.textAlign = "left";
  const line = billLine(bill, p.people, p.initialsOnly);
  ctx.fillText(ellipsize(ctx, bill.paidBy ? p.space : line, inner - ctx.measureText(day).width - 32), left, top + 82);

  let y = top + 104;
  ctx.fillStyle = pal.ink;
  ctx.font = `800 ${size}px ${display}`;
  for (const l of lines) { y += lineH; ctx.fillText(l, left, y - Math.round(size * 0.16)); }
  if (total) {
    y += totalSize + 14;
    ctx.font = `800 ${totalSize}px ${display}`;
    ctx.fillText(total, left - totalSize * 0.03, y - Math.round(totalSize * 0.14));
  }
  if (bill.paidBy) {
    y += 58;
    ctx.fillStyle = pal.muted;
    ctx.font = `600 34px ${ui}`;
    ctx.fillText(ellipsize(ctx, line, inner), left, y - 14);
  }

  // The tear line.
  y = top + head + 40;
  const faint = p.dark ? "#55436F" : "#D5C9DD";
  ctx.strokeStyle = faint;
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
  ctx.setLineDash([]);
  y += isList ? 40 : 38;
  /** The longest way to write a name that fits. */
  const named = (name: string, room: number) => shorterNames(name).find((n) => ctx.measureText(n).width <= room) ?? ellipsize(ctx, name, room);

  if (!isList) {
    const fr = bill.rows.length > 1 ? 50 : 68, reach = 190;
    const a = left + reach / 2, b = right - reach / 2;
    bill.rows.forEach((row, i) => {
      const cy = y + 14 + fr;
      faces.get(row.from)!(ctx, a, cy, fr, pal.paper, `800 ${Math.round(fr * 0.68)}px ${ui}`);
      faces.get(row.to)!(ctx, b, cy, fr, pal.paper, `800 ${Math.round(fr * 0.68)}px ${ui}`);
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = `600 ${fr > 60 ? 34 : 30}px ${ui}`;
      const under = cy + fr + (fr > 60 ? 54 : 44);
      ctx.fillText(named(parts[i].from, reach + 50), a, under);
      ctx.fillText(named(parts[i].to, reach + 50), b, under);
      const from = a + fr + 30, to = b - fr - 30;
      const s = fit(parts[i].amount, 800, display, fr > 60 ? 84 : 64, 40, to - from);
      ctx.font = `800 ${s}px ${display}`;
      ctx.fillText(parts[i].amount, (from + to) / 2, cy - 2);
      arrow(ctx, from, to, cy + (fr > 60 ? 38 : 30), fr > 60 ? 24 : 19, pal.accent, fr > 60 ? 7 : 6, rnd);
      y += rowH;
    });
  } else {
    const fr = Math.round(rowH * 0.34);
    const ownPart = { from: ownName(p), to: "", amount: billAmount(bill, bill.ownMinor) };
    const rows = [...parts.map((text, i) => ({ id: bill.rows[i].from, text })), ...(own ? [{ id: bill.paidBy!, text: ownPart }] : [])];
    m.font = `800 44px ${display}`;
    const wide = Math.max(...rows.map((r) => m.measureText(r.text.amount).width));
    const nameX = left + fr * 2 + 24, amountR = right - fr * 2 - 78; // the arrow and the other face stand after it
    for (const { id, text } of rows) {
      const mid = y + rowH / 2, isOwn = !text.to;
      faces.get(id)!(ctx, left + fr, mid, fr, pal.paper, `800 26px ${ui}`);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "right";
      ctx.fillStyle = isOwn ? pal.muted : pal.ink; // what whoever paid had themselves stays with them
      ctx.font = `800 44px ${display}`;
      ctx.fillText(text.amount, amountR, mid + 15);
      const aw = ctx.measureText(text.amount).width;
      ctx.textAlign = "left";
      ctx.font = `600 36px ${ui}`;
      const name = named(text.from, amountR - wide - 24 - nameX);
      ctx.fillText(name, nameX, mid + 13);
      // Dots lead the eye from the name to the amount, like on a till's paper.
      const dotFrom = nameX + ctx.measureText(name).width + 22, dotTo = amountR - aw - 22;
      if (dotTo - dotFrom > 30) {
        ctx.save();
        ctx.strokeStyle = faint;
        ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.setLineDash([0.1, 16]);
        ctx.beginPath(); ctx.moveTo(dotFrom, mid + 10); ctx.lineTo(dotTo, mid + 10); ctx.stroke();
        ctx.restore();
      }
      if (!isOwn) {
        arrow(ctx, amountR + 20, right - fr * 2 - 18, mid, 13, pal.accent, 5, rnd);
        faces.get(bill.paidBy!)!(ctx, right - fr, mid, fr, pal.paper, `800 26px ${ui}`);
      }
      y += rowH;
    }
  }
  ctx.restore();

  signature(ctx, pal, ui, W, H - 56, tr("split on wecanwhen.app"));
  return c;
}

const ownName = (p: BillCardInput) => nameOn(p.people, p.bill.paidBy!, p.initialsOnly);

/** PNG of the receipt. */
export async function billCardFile(p: BillCardInput): Promise<File> {
  const c = await drawBillCard(p);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  return new File([blob], "wecanwhen-receipt.png", { type: "image/png" });
}
