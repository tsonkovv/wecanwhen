/**
 * The printing kit for the drawn profile pictures (avatars.ts, avatarsNight.ts):
 * inks and small path helpers in a 100×100 box.
 */
const SIZE = 100;
export const INK = "#24324A";
export const PAPER = "#F4ECDD";
export const VERMILION = "#D9542C";
export const OCHRE = "#E3A33B";
export const SAGE = "#6E9F7A";
export const ROSE = "#E38A8A";
export const TEAL = "#3F7F86";

/** Night prints (WCW-218): the deep paper and the gold foil (a gradient avatarSvg defines). */
export const NIGHT = "#18213C";
export const GOLD = "url(#au)";

const r1 = (n: number) => Math.round(n * 100) / 100;
/** An ellipse as a path. */
export const e = (cx: number, cy: number, rx: number, ry = rx) =>
  `M${r1(cx - rx)} ${cy}A${rx} ${ry} 0 1 0 ${r1(cx + rx)} ${cy}A${rx} ${ry} 0 1 0 ${r1(cx - rx)} ${cy}Z`;

/** The same path flipped left to right across the middle (absolute commands only). */
export function mirror(d: string): string {
  const out: string[] = [];
  for (const [, cmd, args] of d.matchAll(/([MLCQSTHVAZ])([^MLCQSTHVAZ]*)/g)) {
    const n = args.trim() ? args.trim().split(/[\s,]+/).map(Number) : [];
    if (cmd === "H") out.push(`H${n.map((x) => r1(SIZE - x)).join(" ")}`);
    else if (cmd === "V" || cmd === "Z") out.push(cmd + n.join(" "));
    else if (cmd === "A") {
      const m: number[] = [];
      for (let i = 0; i + 7 <= n.length; i += 7) m.push(n[i], n[i + 1], -n[i + 2], n[i + 3], n[i + 4] ? 0 : 1, r1(SIZE - n[i + 5]), n[i + 6]);
      out.push(`A${m.join(" ")}`);
    } else out.push(cmd + n.map((v, i) => (i % 2 === 0 ? r1(SIZE - v) : v)).join(" "));
  }
  return out.join("");
}

/** A filled shape. */
export const f = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}"${extra && ` ${extra}`}/>`;
/** A shape and its mirror image. */
export const f2 = (d: string, fill: string) => f(d, fill) + f(mirror(d), fill);
/** A line, by default cut out of the ink in the paper colour. */
export const cut = (d: string, w = 1.4, colour = PAPER) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const cut2 = (d: string, w = 1.4, colour = PAPER) => cut(d, w, colour) + cut(mirror(d), w, colour);

/** Spines round the top of a head, for the hedgehog. */
export function quills(cx: number, cy: number, outer: number, inner: number, n: number, from: number, to: number): string {
  const pts: string[] = [];
  for (let k = 0; k <= n * 2; k++) {
    const a = ((from + ((to - from) * k) / (n * 2)) * Math.PI) / 180;
    const r = k % 2 ? outer : inner;
    pts.push(`${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`);
  }
  return `M${pts.join("L")}Z`;
}

/** Shoulders: a round bust under every head. */
export const shoulders = (fill: string, top = 80) => f(`M8 100C10 ${top + 6} 28 ${top} 50 ${top}C72 ${top} 90 ${top + 6} 92 100Z`, fill);

/** A four-point star in gold foil. */
export const star = (x: number, y: number, r: number) =>
  f(`M${x} ${r1(y - r)}Q${x} ${y} ${r1(x + r)} ${y}Q${x} ${y} ${x} ${r1(y + r)}Q${x} ${y} ${r1(x - r)} ${y}Q${x} ${y} ${x} ${r1(y - r)}Z`, GOLD);
