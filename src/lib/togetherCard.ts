"use client";
/**
 * The Free Together card (WCW-032): a picture of the result, drawn on this
 * device (canvas → PNG) for stories (9:16) and chats (1:1). Shows the verdict,
 * the names as typed (or initials), the week with the shared blocks in lime and
 * where to find your own. Never shows anything the link doesn't already hold.
 */
import { installBrowser } from "./domain/install";
import { PARTS, daysOf, rankIdeas, sharedBlocks, verdict, type Together } from "./domain/together";
import { dayMonth, isThisWeek, namesLine, topWindows, verdictText, weekdayShort, windowLabel } from "./together";
import { formatLocale, msg, tr } from "./i18n";

export type CardShape = "story" | "square";

const PALETTE = {
  light: { bg: "#FFF7F3", surface: "#FFFFFF", ink: "#2E1649", muted: "#6D6380", empty: "#F1EAF0", shared: "#E6F29A", onShared: "#2E1649", accent: "#7C5CEB", pill: "#2E1649", onPill: "#FFFFFF" },
  dark: { bg: "#1A1225", surface: "#261B36", ink: "#FBF7FF", muted: "#C2B6D6", empty: "#33274A", shared: "#E6F29A", onShared: "#2E1649", accent: "#C9A7F2", pill: "#E6F29A", onPill: "#2E1649" },
};
const PART_SHORT = [msg("Morning"), msg("Afternoon"), msg("Evening"), msg("Night")];

/**
 * Waits for the letters a card is drawn with; `letters` brings the parts of a font its words need. Next.js names a stand-in made of
 * the phone's own Arial beside each font, and a phone without Arial (Android) refuses that one at once: one refusal must not end
 * the wait for the others, or the card is drawn in the phone's own letters (WCW-262).
 */
export async function cardFonts(fonts: string[], letters?: string): Promise<void> {
  await Promise.allSettled(fonts.map((f) => document.fonts.load(f, letters)));
  await document.fonts.ready;
}

export function fontOf(cssVar: string): string {
  const probe = document.createElement("span");
  probe.style.fontFamily = `var(${cssVar})`;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  document.body.appendChild(probe);
  const f = getComputedStyle(probe).fontFamily || "system-ui, sans-serif";
  probe.remove();
  return f;
}

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function check(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, size / 7);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.35, cy);
  ctx.lineTo(cx - size * 0.08, cy + size * 0.28);
  ctx.lineTo(cx + size * 0.38, cy - size * 0.3);
  ctx.stroke();
  ctx.restore();
}

export async function drawCard(t: Together, opts: { shape: CardShape; dark: boolean; initialsOnly: boolean }): Promise<HTMLCanvasElement> {
  const W = 1080;
  const H = opts.shape === "story" ? 1920 : 1080;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const p = opts.dark ? PALETTE.dark : PALETTE.light;
  const display = fontOf("--font-display");
  const ui = fontOf("--font-ui");
  await cardFonts([`800 80px ${display}`, `600 32px ${ui}`]);

  const days = daysOf(t);
  const DAYS = days.length;
  const v = verdict(t.people, days);
  const shared = sharedBlocks(t.people);
  const best = topWindows(shared, 1, days)[0];
  const idea = rankIdeas(t)[0];
  const story = opts.shape === "story";
  const pad = story ? 88 : 72;

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);
  // soft brand glow
  const g = ctx.createRadialGradient(W * 0.85, story ? 260 : 120, 40, W * 0.85, story ? 260 : 120, story ? 720 : 520);
  g.addColorStop(0, opts.dark ? "rgba(169,139,247,0.35)" : "rgba(201,167,242,0.55)");
  g.addColorStop(1, opts.dark ? "rgba(169,139,247,0)" : "rgba(201,167,242,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  let y = story ? 150 : 96;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = p.accent;
  ctx.font = `700 ${story ? 34 : 28}px ${ui}`;
  ctx.fillText(tr("When are we free?").toLocaleUpperCase(formatLocale()), pad, y);

  // One line each: a long one gets smaller letters, it doesn't run off the picture (WCW-253).
  const oneLine = (text: string, weight: number, size: number) => {
    ctx.font = `${weight} ${size}px ${ui}`;
    const fits = Math.min(1, (W - pad * 2) / ctx.measureText(text).width);
    if (fits < 1) ctx.font = `${weight} ${Math.floor(size * fits)}px ${ui}`;
    ctx.fillText(text, pad, y);
  };
  y += story ? 70 : 56;
  ctx.fillStyle = p.muted;
  const week = `${dayMonth(days[0])} – ${dayMonth(days[DAYS - 1])}`;
  oneLine(`${namesLine(t, opts.initialsOnly)} · ${week}`, 600, story ? 40 : 32);

  const headSize = story ? 112 : 84;
  ctx.font = `800 ${headSize}px ${display}`;
  ctx.fillStyle = p.ink;
  const lines = wrap(ctx, verdictText(v, isThisWeek(t, Date.now())), W - pad * 2);
  y += story ? 60 : 36;
  for (const line of lines) {
    y += headSize * 1.05;
    ctx.fillText(line, pad, y);
  }
  if (best && v.kind !== "all-week") {
    y += story ? 92 : 64;
    ctx.fillStyle = p.ink;
    oneLine(tr("Best bet: {window}", { window: windowLabel(days, best, Date.now()) }), 700, story ? 44 : 34);
  }
  // The plan people voted for (WCW-144): "Bowling · 3 in".
  if (idea && idea.votes > 0) {
    y += story ? 64 : 48;
    ctx.fillStyle = p.accent;
    oneLine(tr("{idea} · {n} in", { idea: idea.text, n: idea.votes }), 700, story ? 40 : 30);
  }

  // week grid: story = days as rows, square = days as columns
  const top = y + (story ? 80 : 44);
  const footerH = story ? 220 : 150;
  const gridH = H - top - footerH;
  const gap = story ? 14 : 10;
  ctx.textBaseline = "middle";
  if (story) {
    const labelW = 150;
    const headH = 50;
    const cw = (W - pad * 2 - labelW - gap * 3) / 4;
    const ch = Math.min(118, (gridH - headH - gap * (DAYS - 1)) / DAYS);
    ctx.font = `700 28px ${ui}`;
    ctx.fillStyle = p.muted;
    PART_SHORT.forEach((label, k) => {
      ctx.textAlign = "center";
      ctx.fillText(tr(label), pad + labelW + k * (cw + gap) + cw / 2, top + headH / 2);
    });
    for (let d = 0; d < DAYS; d++) {
      const ry = top + headH + d * (ch + gap);
      ctx.textAlign = "left";
      ctx.fillStyle = p.ink;
      ctx.font = `800 36px ${ui}`;
      ctx.fillText(DAYS > 7 ? `${weekdayShort(days[d])} ${Number(days[d].slice(8))}` : weekdayShort(days[d]), pad, ry + ch / 2);
      for (let k = 0; k < PARTS.length; k++) {
        const on = shared[d * 4 + k];
        const x = pad + labelW + k * (cw + gap);
        ctx.fillStyle = on ? p.shared : p.empty;
        roundRect(ctx, x, ry, cw, ch, 22);
        if (on) check(ctx, x + cw / 2, ry + ch / 2, Math.min(cw, ch) * 0.5, p.onShared);
      }
    }
  } else {
    const labelW = 160;
    const headH = 44;
    const cw = (W - pad * 2 - labelW - gap * (DAYS - 1)) / DAYS;
    const ch = Math.min(110, (gridH - headH - gap * 3) / 4);
    for (let d = 0; d < DAYS; d++) {
      ctx.textAlign = "center";
      ctx.fillStyle = p.ink;
      ctx.font = `800 28px ${ui}`;
      ctx.fillText(DAYS > 7 ? weekdayShort(days[d]).slice(0, 2) : weekdayShort(days[d]), pad + labelW + d * (cw + gap) + cw / 2, top + headH / 2);
    }
    for (let k = 0; k < PARTS.length; k++) {
      const ry = top + headH + k * (ch + gap);
      ctx.textAlign = "left";
      ctx.fillStyle = p.muted;
      ctx.font = `700 26px ${ui}`;
      ctx.fillText(tr(PART_SHORT[k]), pad, ry + ch / 2);
      for (let d = 0; d < DAYS; d++) {
        const on = shared[d * 4 + k];
        const x = pad + labelW + d * (cw + gap);
        ctx.fillStyle = on ? p.shared : p.empty;
        roundRect(ctx, x, ry, cw, ch, 18);
        if (on) check(ctx, x + cw / 2, ry + ch / 2, Math.min(cw, ch) * 0.5, p.onShared);
      }
    }
  }

  // footer pill
  ctx.textAlign = "center";
  const fy = H - footerH / 2 - (story ? 20 : 0);
  ctx.font = `800 ${story ? 40 : 34}px ${ui}`;
  const label = tr("Find yours at wecanwhen.app");
  const fw = ctx.measureText(label).width + 96;
  const fh = story ? 104 : 88;
  ctx.fillStyle = p.pill;
  roundRect(ctx, (W - fw) / 2, fy - fh / 2, fw, fh, fh / 2);
  ctx.fillStyle = p.onPill;
  ctx.fillText(label, W / 2, fy + 2);
  return c;
}

/** PNG file of the card, for the share sheet or a download. */
export async function cardFile(t: Together, opts: { shape: CardShape; dark: boolean; initialsOnly: boolean }): Promise<File> {
  const c = await drawCard(t, opts);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the picture."))), "image/png"));
  return new File([blob], `wecanwhen-${opts.shape}.png`, { type: "image/png" });
}

/** Opens the share sheet with the picture where the platform can share files, else downloads it. Returns how. */
export async function shareOrSave(file: File, text: string): Promise<"shared" | "saved" | "cancelled"> {
  const data = { files: [file], text };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return "cancelled";
    }
  }
  return download(file);
}

/** Kept, not sent: an iPhone puts a picture among its photos only from its own share sheet, so there it goes alone; everything else downloads it. */
export async function savePicture(file: File): Promise<"shared" | "saved" | "cancelled"> {
  const isApple = installBrowser(navigator.userAgent, navigator.maxTouchPoints).startsWith("ios-");
  if (isApple && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return "cancelled";
    }
  }
  return download(file);
}

function download(file: File): "saved" {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return "saved";
}
