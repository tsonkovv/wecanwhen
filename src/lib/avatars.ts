import { msg } from "./i18n";
import { type AvatarId } from "./domain/avatars";

export { AVATAR_IDS, cleanAvatar, type AvatarId } from "./domain/avatars";

/**
 * Drawn profile pictures (WCW-107, WCW-D85): ten original animals printed like
 * linocuts. A person's pick syncs as a short key ("fox", "owl").
 *
 * The look follows the app's paper cards and stamps: two inks (a deep navy and one
 * spot colour per animal) on a tinted paper disc, details cut out of the ink in the
 * paper colour, and a light grain where the roller missed. Each portrait carries its
 * own backdrop, so contrast is the same in every Style, light or dark.
 * Plain paths in a 100×100 box: the whole set is a few KB.
 */
export interface AvatarArt { id: AvatarId; name: string; backdrop: string; body: string }

const SIZE = 100;
const INK = "#24324A";
const PAPER = "#F4ECDD";
const VERMILION = "#D9542C";
const OCHRE = "#E3A33B";
const SAGE = "#6E9F7A";
const ROSE = "#E38A8A";
const TEAL = "#3F7F86";

const r1 = (n: number) => Math.round(n * 100) / 100;
/** An ellipse as a path. */
const e = (cx: number, cy: number, rx: number, ry = rx) =>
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
const f = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
/** A shape and its mirror image. */
const f2 = (d: string, fill: string) => f(d, fill) + f(mirror(d), fill);
/** A line, by default cut out of the ink in the paper colour. */
const cut = (d: string, w = 1.4, colour = PAPER) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const cut2 = (d: string, w = 1.4, colour = PAPER) => cut(d, w, colour) + cut(mirror(d), w, colour);

/** Spines round the top of a head, for the hedgehog. */
function quills(cx: number, cy: number, outer: number, inner: number, n: number, from: number, to: number): string {
  const pts: string[] = [];
  for (let k = 0; k <= n * 2; k++) {
    const a = ((from + ((to - from) * k) / (n * 2)) * Math.PI) / 180;
    const r = k % 2 ? outer : inner;
    pts.push(`${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`);
  }
  return `M${pts.join("L")}Z`;
}

/** Shoulders: a round bust under every head. */
const shoulders = (fill: string, top = 80) => f(`M8 100C10 ${top + 6} 28 ${top} 50 ${top}C72 ${top} 90 ${top + 6} 92 100Z`, fill);

export const AVATARS: readonly AvatarArt[] = [
  {
    id: "fox", name: msg("Fox"), backdrop: "#DCE6E0",
    body:
      shoulders(INK, 82) +
      f2("M29 40L22 11C31 14 39 22 43 30Z", INK) +
      cut2("M27 33L24.5 18", 1.4, VERMILION) +
      f("M50 24C67 24 79 35 80 50C81 62 72 72 62 77L50 86L38 77C28 72 19 62 20 50C21 35 33 24 50 24Z", VERMILION) +
      f("M20 52C26 62 36 70 46 74L50 86L54 74C64 70 74 62 80 52C72 60 62 62 56 60L50 66L44 60C38 62 28 60 20 52Z", PAPER) +
      f2(e(38, 48, 3.4, 2.6), INK) +
      f("M46 78C46 75 54 75 54 78C54 81 52 83 50 83C48 83 46 81 46 78Z", INK) +
      cut("M44 32L46 38M50 30V37M56 32L54 38", 1.4),
  },
  {
    id: "bear", name: msg("Bear"), backdrop: "#F1E8D8",
    body:
      shoulders(VERMILION, 84) +
      f2(e(27, 32, 10), INK) + cut2(e(27, 33, 5)) +
      f("M50 24C69 24 80 38 80 56C80 74 67 84 50 84C33 84 20 74 20 56C20 38 31 24 50 24Z", INK) +
      cut2("M30 40L33 44M36 34L38 38M44 30L45 34", 1.3) +
      f(e(50, 66, 13, 10), VERMILION) +
      f(e(50, 61.5, 4.5, 3.2), INK) +
      cut("M50 64.5V68M46 70C48 71.5 50 70.5 50 68C50 70.5 52 71.5 54 70", 1.4, INK) +
      cut2("M35 54C37 51.5 41 51.5 43 54", 2) +
      cut2("M24 62L29 64M23 68L28 69", 1.2),
  },
  {
    id: "owl", name: msg("Owl"), backdrop: "#E9DCC4",
    body:
      f("M20 100C16 78 17 52 22 40L18 18L34 30C44 26 56 26 66 30L82 18L78 40C83 52 84 78 80 100Z", INK) +
      f2(e(38, 48, 11), OCHRE) + f2(e(38, 48, 5.5), INK) + f2(e(36.5, 46.5, 1.6), PAPER) +
      f("M46 58H54L50 66Z", OCHRE) +
      cut("M24 34C32 30 42 34 50 40C58 34 68 30 76 34", 1.6) +
      cut("M30 74L34 78L38 74M42 74L46 78L50 74M50 74L54 78L58 74M62 74L66 78L70 74M36 84L40 88L44 84M46 84L50 88L54 84M56 84L60 88L64 84", 1.3),
  },
  {
    id: "hare", name: msg("Hare"), backdrop: "#F0D7C8",
    body:
      shoulders(SAGE, 84) +
      f2("M36 40C30 26 30 6 37 6C44 6 44 26 43 38Z", INK) +
      cut2("M37 34C35 24 35 13 37 11", 1.6) +
      f("M50 34C67 34 78 46 78 60C78 76 66 86 50 86C34 86 22 76 22 60C22 46 33 34 50 34Z", INK) +
      f2(e(38, 56, 3.6, 4), PAPER) + f2(e(38.6, 56.6, 2, 2.6), INK) +
      f("M46.5 64H53.5L50 67.5Z", ROSE) +
      cut("M50 67.5V70M46 72C48 73.5 50 72.5 50 70C50 72.5 52 73.5 54 72", 1.4) +
      cut2("M44 66L28 63M44 68.5L29 71", 1) +
      cut("M44 40L45 45M50 38V44M56 40L55 45", 1.2),
  },
  {
    id: "cat", name: msg("Cat"), backdrop: "#E4E1EF",
    body:
      shoulders(INK, 82) +
      f("M33 85C40 88 60 88 67 85L66 90C59 93 41 93 34 90Z", VERMILION) +
      f(e(50, 93, 3.4), OCHRE) +
      f2("M23 46L23 14C32 17 40 25 43 31Z", INK) +
      cut2("M27 36L27 21", 1.4, ROSE) +
      f("M50 27C68 27 80 38 80 54C80 70 68 80 50 80C32 80 20 70 20 54C20 38 32 27 50 27Z", INK) +
      cut("M44 31L46 39M50 29V39M56 31L54 39", 1.6) +
      cut2("M20.5 56L28 57.5M21.5 62L28 62", 1.5) +
      f2(e(38.5, 51, 5.4, 4.6), OCHRE) + f2(e(38.5, 51, 1.4, 3.8), INK) + f2(e(37, 49.2, 1.1), PAPER) +
      f("M47 60H53L50 63.5Z", ROSE) +
      cut("M50 63.5V66M46.5 67.5C48.5 69 50 68 50 66C50 68 51.5 69 53.5 67.5", 1.3) +
      cut2("M40 66L24 63.5M40 68.5L25 71.5", 0.9),
  },
  {
    id: "frog", name: msg("Frog"), backdrop: "#F2DCD5",
    body:
      shoulders(INK, 80) +
      f2(e(31, 42, 12, 11), SAGE) +
      f("M13 63C13 49 28 41 50 41C72 41 87 49 87 63C87 75 71 81 50 81C29 81 13 75 13 63Z", SAGE) +
      f2(e(31, 42, 7.5), OCHRE) + f2(e(31, 42, 5, 2.4), INK) + f2(e(29, 40, 1.3), PAPER) +
      f(e(40, 56, 3, 2), INK) + f(e(62, 52, 2.4, 1.8), INK) + f(e(70, 61, 2.6, 2), INK) + f(e(28, 60, 2, 1.6), INK) +
      f(e(46, 53, 1, 0.8), INK) + f(e(54, 53, 1, 0.8), INK) +
      cut("M24 66C36 72 64 72 76 66", 1.8, INK),
  },
  {
    id: "hedgehog", name: msg("Hedgehog"), backdrop: "#E6EDD9",
    body:
      f(quills(50, 104, 50, 40, 15, 180, 360), INK) +
      f(quills(50, 55, 40, 28, 12, 150, 390), INK) +
      cut(quills(50, 55, 30, 22, 11, 158, 382), 1.2) +
      f("M50 38C61 38 70 44 70 54C70 64 61 73 50 80C39 73 30 64 30 54C30 44 39 38 50 38Z", PAPER) +
      f2(e(41, 53, 3, 3.2), INK) + f2(e(40, 52, 0.9), PAPER) +
      f(e(50, 76.5, 4, 3), INK) +
      cut2("M32 59C36 65 41 70 46 74", 1.4, OCHRE) +
      f("M57 20C63 12 73 12 76 16C72 22.5 63 25 57 20Z", VERMILION) +
      cut("M58.5 19.5C64 17.5 69 16.5 73.5 16", 1, PAPER),
  },
  {
    id: "sheep", name: msg("Sheep"), backdrop: "#DDE7EE",
    body:
      f("M8 100C8 90 13 84 19 83C19 77 27 74 32 77C35 72 43 71 48 75C52 71 60 72 63 77C68 74 76 77 77 83C84 83 92 90 92 100Z", PAPER) +
      cut("M19 83C21 86 24 87 27 86M48 75C47 79 49 82 52 82M77 83C74 85 72 87 72 90", 1.3, INK) +
      f2("M35 50C27 47 18 48.5 15 53C19 57.5 28 57.5 36 55Z", INK) +
      cut2("M37 37C27 28 13 34 15 47C17 57 31 57 31 48C31 42 24.5 42 24.5 46.5", 6, OCHRE) +
      cut2("M33 33.5L30 37M26 32L25.5 36.5M19 36L21.5 39.5M16.5 44L20.5 45", 1.1, INK) +
      f("M50 34C60 34 66.5 42 66.5 54C66.5 66 60 77 50 77C40 77 33.5 66 33.5 54C33.5 42 40 34 50 34Z", INK) +
      [e(36, 33, 8), e(64, 33, 8), e(43.5, 26, 8.5), e(56.5, 26, 8.5), e(50, 35, 9)].map((d) => f(d, PAPER) + cut(d, 1.2, INK)).join("") +
      f(e(50, 29, 7), PAPER) +
      f2(e(42.5, 53, 3.4, 2.8), OCHRE) + f2(e(42.5, 53, 2.3, 0.9), INK) +
      cut("M46 67C47 66 48.2 66 48.6 67.6M54 67C53 66 51.8 66 51.4 67.6M47 72C49 73.5 51 73.5 53 72", 1.3),
  },
  {
    id: "otter", name: msg("Otter"), backdrop: "#EFE3C9",
    body:
      shoulders(TEAL, 80) +
      cut("M30 90C38 86 62 86 70 90", 1.3, PAPER) +
      f2(e(24.5, 41, 5.2, 4.6), INK) +
      f("M50 22C66 22 77 34 77 48C77 64 66 78 50 78C34 78 23 64 23 48C23 34 34 22 50 22Z", INK) +
      f(e(50, 62, 14, 10), PAPER) +
      f2(e(38.5, 46, 3.6), PAPER) + f2(e(38.9, 46.5, 2.2), INK) +
      f("M43.5 56C43.5 52.8 56.5 52.8 56.5 56C56.5 59.2 52.5 61.2 50 61.2C47.5 61.2 43.5 59.2 43.5 56Z", INK) +
      cut("M50 61.2V64.5M46.5 66.5C48.5 68 50 67 50 64.5C50 67 51.5 68 53.5 66.5", 1.3, INK) +
      cut2("M37 61L20 58M37 64L21 66", 0.9, INK) + cut2("M27 59.5L20 58M27 65.2L21 66", 0.9) +
      cut2("M34 30L36 34M42 26L43 30", 1.2),
  },
  {
    id: "badger", name: msg("Badger"), backdrop: "#CFE0E3",
    body:
      shoulders(OCHRE, 82) +
      f2(e(26.5, 37, 5.5, 5), INK) +
      f("M50 20C66 20 78 32 80 46C82 60 70 76 50 80C30 76 18 60 20 46C22 32 34 20 50 20Z", PAPER) +
      f2("M32 24C36.5 23 39.5 27.5 41 35C42.5 45 42.5 56 44.5 68C42.5 71.5 39.5 71 38 69C34.5 61 31 54 28 48C25 42 26.5 29 32 24Z", INK) +
      f2(e(36, 50, 2.6, 2.8), PAPER) + f2(e(36.2, 50.4, 1.5, 1.8), INK) +
      f(e(50, 74, 5.2, 3.6), INK),
  },
];

/** The art for a stored key, or undefined for none / an unknown key from a newer app. */
export const avatarArt = (id: string | null | undefined): AvatarArt | undefined =>
  id ? AVATARS.find((a) => a.id === id) : undefined;

/** Stand-alone SVG markup (a round print with grain), for image sources, previews and tests. */
export function avatarSvg(id: string, size = 64): string {
  const a = avatarArt(id);
  if (!a) return "";
  // Grain: fractal noise knocks small specks out of the ink, like a hand-rolled print.
  const grain = `<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${a.id.length * 7}"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -3 2.65"/><feComposite in="SourceGraphic" operator="in"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><defs><clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath>${grain}</defs><g clip-path="url(#c)"><rect width="100" height="100" fill="${a.backdrop}"/><g filter="url(#g)">${a.body}</g></g></svg>`;
}

const uris = new Map<string, string>();
/** A data: URL for an <img>/Avatar src, built once per character. */
export function avatarSrc(id: string | null | undefined): string | undefined {
  const a = avatarArt(id);
  if (!a) return undefined;
  let u = uris.get(a.id);
  if (!u) uris.set(a.id, (u = `data:image/svg+xml,${encodeURIComponent(avatarSvg(a.id, 128))}`));
  return u;
}
