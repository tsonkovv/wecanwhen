import { msg } from "./i18n";
import { type AvatarId } from "./domain/avatars";

export { AVATAR_IDS, cleanAvatar, type AvatarId } from "./domain/avatars";

/**
 * Drawn profile portraits (WCW-107, WCW-D85). Ten original, chubby animal busts a
 * person can pick as their picture; the pick syncs as a short key ("fox", "owl").
 *
 * Painted like a cut-paper portrait: flat colour layers for fur, shade and light,
 * outlined in a darker tone of each animal's own colour (never one generic black
 * line), real eye structure (iris, pupil shape, catch-light) and a bit of clothing.
 * Each sits on its own muted backdrop, so contrast is the same in every Style,
 * light or dark. Plain paths in a 100×100 box: the whole set is a few KB.
 *
 * A part is [path, fill, stroke?, strokeWidth?]; fill "none" makes a line.
 */
export type AvatarPart = readonly [d: string, fill: string, stroke?: string, width?: number];
export interface AvatarArt { id: AvatarId; name: string; backdrop: string; parts: readonly AvatarPart[] }

const SIZE = 100;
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

/** A part and its mirror image. */
const pair = (d: string, fill: string, stroke?: string, w?: number): AvatarPart[] => [
  [d, fill, stroke, w],
  [mirror(d), fill, stroke, w],
];

interface EyeOpts { r: number; ry?: number; dark: string; iris?: string; pupil?: "round" | "slit" | "bar"; rim?: string }
/** An eye: optional iris and pupil shape, and two catch-lights, which is what makes it look alive. */
function eye(cx: number, cy: number, o: EyeOpts): AvatarPart[] {
  const ry = o.ry ?? o.r;
  const parts: AvatarPart[] = [];
  if (o.iris) {
    parts.push([e(cx, cy, o.r, ry), o.iris, o.rim ?? o.dark, 1.2]);
    const p = o.pupil === "slit" ? e(cx, cy, r1(o.r * 0.26), r1(ry * 0.82)) : o.pupil === "bar" ? e(cx, cy, r1(o.r * 0.68), r1(ry * 0.3)) : e(cx, cy, r1(o.r * 0.55), r1(ry * 0.55));
    parts.push([p, o.dark]);
  } else parts.push([e(cx, cy, o.r, ry), o.dark, o.rim, o.rim ? 1.2 : undefined]);
  parts.push([e(r1(cx - o.r * 0.34), r1(cy - ry * 0.38), r1(Math.max(0.7, o.r * 0.28))), "#FFFDF8"]);
  parts.push([e(r1(cx + o.r * 0.32), r1(cy + ry * 0.34), r1(Math.max(0.4, o.r * 0.12))), "#FFFDF8"]);
  return parts;
}
const eyes = (cx: number, cy: number, o: EyeOpts) => [...eye(cx, cy, o), ...eye(SIZE - cx, cy, o)];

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

const CREAM = "#F6EEE2";

export const AVATARS: readonly AvatarArt[] = [
  {
    id: "fox", name: msg("Fox"), backdrop: "#43706B",
    parts: [
      // knit scarf
      ["M14 100C16 84 30 75 50 75C70 75 84 84 86 100Z", "#D9A441", "#94691F", 1.6],
      ["M30 80L33 92M40 77L42 90M50 76V90M60 77L58 90M70 80L67 92", "none", "#B9852C", 1.6],
      ...pair("M26 40L21 10C30 12 39 21 43 28Z", "#D46E2C", "#7A3415", 1.6),
      ...pair("M28 34L25.5 17C30 19.5 34.5 24 37 29Z", "#3B2218"),
      ...pair("M24 54C18 58 14 63 15 67L20 65.5L19 70.5L26 68L30 72Z", CREAM, "#B9A48C", 1.2),
      ["M50 23C66 23 78 33 80 47C82 58 76 66 68 70C62 74 56 76 50 76C44 76 38 74 32 70C24 66 18 58 20 47C22 33 34 23 50 23Z", "#E07A35", "#7A3415", 1.6],
      ["M50 23C45 23 42 29 44 35C47 37 53 37 56 35C58 29 55 23 50 23Z", "#C8622A"],
      ...pair("M21 51C25 61 32 68 42 72C46 73 48 73 50 71V60C44 60 39 57 35 53C30 53 25 53 21 51Z", CREAM),
      ...eyes(38.5, 48.5, { r: 4.4, ry: 3.8, dark: "#24150D", iris: "#C9892B", rim: "#5A3016" }),
      ["M45 60.5C45 57.5 55 57.5 55 60.5C55 63.5 52 65.5 50 65.5C48 65.5 45 63.5 45 60.5Z", "#24150D"],
      [e(48.4, 59.6, 1.2, 0.8), "#8A6A58"],
      ["M50 65.5V68.5M46 70C48 71 50 70.5 50 68.5C50 70.5 52 71 54 70", "none", "#5A3320", 1.4],
    ],
  },
  {
    id: "bear", name: msg("Bear"), backdrop: "#9DB4C9",
    parts: [
      // rust jumper, shirt collar
      ["M14 100C16 82 30 74 50 74C70 74 84 82 86 100Z", "#B5523B", "#6E2E20", 1.6],
      ["M40 76L50 86L60 76", "#F2EDE4", "#9C9288", 1.2],
      ...pair(e(27, 29, 10), "#8A5A3B", "#4A2E1E", 1.6),
      ...pair(e(27, 30, 5.5), "#C79B78"),
      [e(50, 50, 29, 27), "#8A5A3B", "#4A2E1E", 1.6],
      ["M37 27C44 24 56 24 63 27C58 29.5 42 29.5 37 27Z", "#74492F"],
      ...pair("M22 58C24 66 30 72 38 75", "none", "#74492F", 2),
      [e(50, 62, 13, 10), "#D8B08C", "#A5805F", 1],
      ...eyes(39, 47, { r: 3, dark: "#1F140E" }),
      ["M44 57C44 54 56 54 56 57C56 60 52 62 50 62C48 62 44 60 44 57Z", "#2B1A12"],
      [e(48, 56, 1.3, 0.8), "#7D6252"],
      ["M50 62V65M45 66C47.5 68 50 66.5 50 65C50 66.5 52.5 68 55 66", "none", "#4A2E1E", 1.4],
      // round glasses
      ...pair(e(39, 47, 7.5), "rgba(255,255,255,0.18)", "#2E2A28", 1.8),
      ["M46.5 46C48.5 44.2 51.5 44.2 53.5 46", "none", "#2E2A28", 1.8],
      ...pair("M31.5 45.5L22 42", "none", "#2E2A28", 1.6),
    ],
  },
  {
    id: "owl", name: msg("Owl"), backdrop: "#6F8C76",
    parts: [
      ["M20 100C16 80 16 58 20 44C23 29 34 19 50 19C66 19 77 29 80 44C84 58 84 80 80 100Z", "#A8774B", "#5C3B22", 1.6],
      ...pair("M25 35L18 12L37 26Z", "#A8774B", "#5C3B22", 1.6),
      ...pair("M20 60C25 72 27 86 29 100H19C16 86 16 72 20 60Z", "#8C5F38"),
      [e(50, 88, 19, 16), "#E9D3B0"],
      ["M42 79L45 82L48 79M52 79L55 82L58 79M46 87L49 90L52 87M36 89L39 92L42 89M56 89L59 92L62 89", "none", "#A8774B", 1.4],
      ...pair(e(37.5, 46, 14), "#E9D3B0", "#B08B60", 1),
      ["M23 34C31 29 42 33 50 42C58 33 69 29 77 34", "none", "#5C3B22", 2.2],
      ...eyes(37.5, 46, { r: 8.5, dark: "#1E140D", iris: "#E8A92A", rim: "#7A5223" }),
      ["M45.5 53C47.5 50.5 52.5 50.5 54.5 53L50 62Z", "#D9A43F", "#7A5223", 1.2],
    ],
  },
  {
    id: "raccoon", name: msg("Raccoon"), backdrop: "#D69A7C",
    parts: [
      // olive hoodie
      ["M12 100C14 84 28 76 50 76C72 76 86 84 88 100Z", "#6F7A4A", "#3E4428", 1.6],
      ["M38 77C40 84 44 88 50 88C56 88 60 84 62 77", "none", "#3E4428", 1.4],
      ...pair("M24 37C19 27 21 16 29 15.5C35 17 38 23 38.5 30Z", "#8E8C8F", "#3E3A40", 1.6),
      ...pair("M26.5 32C24 26 25 20 29 19.5C32.5 21 34 25 34 29Z", "#2F2B30"),
      ["M50 22C64 22 74 30 78 40C82 48 86 56 84 62C80 70 66 78 50 78C34 78 20 70 16 62C14 56 18 48 22 40C26 30 36 22 50 22Z", "#9C9A9E", "#3E3A40", 1.6],
      ["M50 23C47 28 47 34 50 41C53 34 53 28 50 23Z", "#5E5B60"],
      ["M29 39C35 34.5 44 36 50 41C56 36 65 34.5 71 39C70.5 43 66.5 44.5 62 44.5H38C33.5 44.5 29.5 43 29 39Z", CREAM],
      ["M21 52C23.5 44 32 42 40 44C46 46 48 50 50 54C52 50 54 46 60 44C68 42 76.5 44 79 52C74.5 58 66 58.5 60 56.5C56 55 53 57 50 60C47 57 44 55 40 56.5C34 58.5 25.5 58 21 52Z", "#2F2B30"],
      ...pair("M16 61C20 67 28 72 36 74C30 69 26 64 24 59Z", CREAM),
      [e(50, 65, 12.5, 9.5), CREAM],
      ...eyes(38, 50, { r: 3.4, dark: "#0F0D10", rim: "#6A6470" }),
      [e(50, 61.5, 4.6, 3.1), "#1E1A1E"],
      ["M50 64.5V67.5M46.5 69C48.5 70.2 50 69.5 50 67.5C50 69.5 51.5 70.2 53.5 69", "none", "#3E3A40", 1.3],
    ],
  },
  {
    id: "hedgehog", name: msg("Hedgehog"), backdrop: "#B9C9A3",
    parts: [
      [quills(50, 104, 50, 40, 15, 180, 360), "#6B4A33", "#3E2A1C", 1.4],
      [quills(50, 54, 40, 28, 12, 150, 390), "#8A6446", "#3E2A1C", 1.4],
      [quills(50, 54, 31, 21, 11, 155, 385), "#B38A62"],
      ...pair(e(31.5, 44, 4.5), "#D9B78F", "#7A5A3E", 1.2),
      ["M50 38C61 38 70 44 70 54C70 64 61 73 50 80C39 73 30 64 30 54C30 44 39 38 50 38Z", "#EBD3B2", "#9B7A58", 1.4],
      ...pair("M31 58C35 64 41 70 46 74", "none", "#D9BC97", 2),
      ...eyes(41, 53, { r: 3.1, dark: "#140E0A" }),
      [e(50, 76.5, 4, 3), "#1F1612"],
      [e(48.8, 75.6, 1, 0.6), "#8B776B"],
      // leaf caught in the spines
      ["M57 20C63 12 73 12 76 16C72 22.5 63 25 57 20Z", "#7FA35A", "#4E6B34", 1.2],
      ["M58.5 19.5C64 17.5 69 16.5 73.5 16", "none", "#4E6B34", 1],
    ],
  },
  {
    id: "otter", name: msg("Otter"), backdrop: "#87B5B0",
    parts: [
      ["M16 100C16 84 30 75 50 75C70 75 84 84 84 100Z", "#6B4630", "#3B2417", 1.6],
      ["M38 78C42 84 58 84 62 78C60 90 40 90 38 78Z", "#C9A27F"],
      ...pair(e(24.5, 41, 5.2, 4.6), "#5E3D2A", "#3B2417", 1.4),
      ["M50 22C66 22 77 34 77 48C77 64 66 78 50 78C34 78 23 64 23 48C23 34 34 22 50 22Z", "#7B5338", "#3B2417", 1.6],
      ["M50 39C62 39 70.5 47.5 70.5 58C70.5 70 62 76.5 50 76.5C38 76.5 29.5 70 29.5 58C29.5 47.5 38 39 50 39Z", "#C9A27F"],
      ...pair(e(43.5, 62, 7.5, 6), "#EBDCC6"),
      ...eyes(38.5, 46, { r: 3.6, dark: "#140C08" }),
      ["M43.5 56C43.5 52.8 56.5 52.8 56.5 56C56.5 59.2 52.5 61.2 50 61.2C47.5 61.2 43.5 59.2 43.5 56Z", "#241712"],
      [e(47.6, 55, 1.4, 0.8), "#857063"],
      ["M50 61.2V64.5M46.5 66.5C48.5 68 50 67 50 64.5C50 67 51.5 68 53.5 66.5", "none", "#4E3324", 1.3],
      ...pair("M38 61.5L21 58.5M38 64L22 66M39 66.5L25 72", "none", "#FBF4EA", 0.9),
    ],
  },
  {
    id: "sheep", name: msg("Sheep"), backdrop: "#6E7D9C",
    parts: [
      // woolly shoulders
      ["M10 100C10 90 14 84 20 83C20 77 28 74 33 77C36 72 44 71 48 75C52 71 60 72 63 77C68 74 76 77 76 83C84 83 90 90 90 100Z", "#F1E8D6", "#A89880", 1.4],
      ...pair("M35 50C27 47 18 48.5 15 53C19 57.5 28 57.5 36 55Z", "#4A3F3B", "#2A2321", 1.4),
      ...pair("M33 52.5C27 51.5 22 52 19.5 53.5C23 55 28 55 33 54.5Z", "#7A6560"),
      // curled horns
      ...pair("M37 37C27 28 13 34 15 47C17 57 31 57 31 48C31 42 24.5 42 24.5 46.5", "none", "#C9A46B", 6.5),
      ...pair("M33 33.5L30 37M26 32L25.5 36.5M19 36L21.5 39.5M16.5 44L20.5 45", "none", "#8C6E3E", 1.2),
      ["M50 34C60 34 66.5 42 66.5 54C66.5 66 60 77 50 77C40 77 33.5 66 33.5 54C33.5 42 40 34 50 34Z", "#4A3F3B", "#2A2321", 1.6],
      [e(50, 68.5, 8.5, 6.5), "#5E514C"],
      // wool cap
      [e(36, 33, 8), "#F1E8D6", "#A89880", 1.2],
      [e(64, 33, 8), "#F1E8D6", "#A89880", 1.2],
      [e(43.5, 26, 8.5), "#F1E8D6", "#A89880", 1.2],
      [e(56.5, 26, 8.5), "#F1E8D6", "#A89880", 1.2],
      [e(50, 35, 9), "#F1E8D6", "#A89880", 1.2],
      [e(50, 29, 7), "#F1E8D6"],
      // sheep's eyes: pale iris, a sideways bar pupil
      ...eyes(42.5, 52.5, { r: 3.4, ry: 2.8, dark: "#1A1412", iris: "#E5D3A0", pupil: "bar", rim: "#1A1412" }),
      ["M46 67C47 66 48.2 66 48.6 67.6M54 67C53 66 51.8 66 51.4 67.6M47 72C49 73.5 51 73.5 53 72", "none", "#231C1A", 1.3],
    ],
  },
  {
    id: "badger", name: msg("Badger"), backdrop: "#D6A35C",
    parts: [
      ["M14 100C16 84 30 77 50 77C70 77 84 84 86 100Z", "#77726C", "#3A3632", 1.6],
      ["M30 86C34 82 40 80 44 81M70 86C66 82 60 80 56 81", "none", "#5A5651", 1.4],
      ...pair(e(26.5, 37, 5.5, 5), "#2A2826", "#F1EEE8", 1.6),
      ["M50 20C66 20 78 32 80 46C82 60 70 76 50 80C30 76 18 60 20 46C22 32 34 20 50 20Z", "#F1EEE8", "#5A5651", 1.6],
      ...pair("M21 50C22 62 28 72 38 77C30 70 26 62 25 54Z", "#B8B3AC"),
      ...pair("M32 24C36.5 23 39.5 27.5 41 35C42.5 45 42.5 56 44.5 68C42.5 71.5 39.5 71 38 69C34.5 61 31 54 28 48C25 42 26.5 29 32 24Z", "#2A2826"),
      ...eyes(36, 50, { r: 3.2, dark: "#0D0C0B", iris: "#6B4A33", rim: "#8A847E" }),
      [e(50, 74, 5.2, 3.6), "#2A2826"],
      [e(48.6, 73, 1.4, 0.8), "#8A847E"],
    ],
  },
  {
    id: "frog", name: msg("Frog"), backdrop: "#D9A59A",
    parts: [
      ["M10 100C12 80 28 70 50 70C72 70 88 80 90 100Z", "#6E9A4A", "#3F5E28", 1.6],
      [e(50, 98, 22, 14), "#E8E0B8"],
      ...pair(e(30, 42, 12.5, 11.5), "#7FAF55", "#3F5E28", 1.6),
      ["M14 62C14 48 28 40 50 40C72 40 86 48 86 62C86 74 70 80 50 80C30 80 14 74 14 62Z", "#7FAF55", "#3F5E28", 1.6],
      ["M22 46C28 44.5 34 46 36 49M78 46C72 44.5 66 46 64 49", "none", "#7FAF55", 3],
      ["M24 68C36 74 64 74 76 68C70 78 30 78 24 68Z", "#B9CF8A"],
      [e(40, 55, 3, 2), "#4F7A33"], [e(61, 50.5, 2.4, 1.8), "#4F7A33"], [e(69, 59, 2.6, 2), "#4F7A33"],
      [e(28, 59, 2, 1.6), "#4F7A33"], [e(50, 47.5, 1.8, 1.4), "#4F7A33"],
      // golden eyes with a frog's flat pupil
      ...eyes(30, 42, { r: 8, dark: "#1A1A10", iris: "#D9A53A", pupil: "bar", rim: "#3F5E28" }),
      [e(46, 53, 1, 0.8), "#2C4219"], [e(54, 53, 1, 0.8), "#2C4219"],
      ["M24 64C36 70 64 70 76 64", "none", "#3F5E28", 1.6],
    ],
  },
  {
    id: "cat", name: msg("Cat"), backdrop: "#B3A3C9",
    parts: [
      ["M16 100C18 84 30 77 50 77C70 77 82 84 84 100Z", "#9A9590", "#4A4643", 1.6],
      ["M34 81C40 84.5 60 84.5 66 81L65 85.5C59 88.5 41 88.5 35 85.5Z", "#B04A3E", "#6E2A22", 1.2],
      [e(50, 90, 3.6), "#D9B24A", "#8C6E22", 1.2],
      ...pair("M24 41L23.5 13C32 15 40 23 42.5 30Z", "#9A9590", "#4A4643", 1.6),
      ...pair("M27.5 35L27 19.5C32 22 36 26 37.5 30Z", "#E2B1A6"),
      ["M50 26C68 26 80 36 80 52C80 68 68 78 50 78C32 78 20 68 20 52C20 36 32 26 50 26Z", "#9A9590", "#4A4643", 1.6],
      ["M44 29.5L46 39M50 27.5V39M56 29.5L54 39", "none", "#5E5955", 2.2],
      ...pair("M20.5 54L30 56M21.5 60.5L30 60.5M24 66.5L31 64.5", "none", "#5E5955", 2),
      ["M50 56C56 56 62 60 62 65C62 70 56 72.5 50 70.5C44 72.5 38 70 38 65C38 60 44 56 50 56Z", "#EDE6DC"],
      ...eyes(38, 49, { r: 5.6, ry: 4.9, dark: "#141210", iris: "#A6BE4E", pupil: "slit", rim: "#3A3634" }),
      ["M47 58H53L50 61.5Z", "#D98A8A", "#8C4A4A", 1],
      ["M50 61.5V64M46.5 65.5C48.5 67 50 66 50 64C50 66 51.5 67 53.5 65.5", "none", "#4A4643", 1.3],
      ...pair("M38 65L21 62M38 67.5L22 70", "none", "#FBF7F0", 0.9),
    ],
  },
];

/** The art for a stored key, or undefined for none / an unknown key from a newer app. */
export const avatarArt = (id: string | null | undefined): AvatarArt | undefined =>
  id ? AVATARS.find((a) => a.id === id) : undefined;

/** Stand-alone SVG markup (a round portrait), for image sources, previews and tests. */
export function avatarSvg(id: string, size = 64): string {
  const a = avatarArt(id);
  if (!a) return "";
  const body = a.parts.map(([d, fill, stroke, w]) =>
    `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${w ?? 1.6}" stroke-linejoin="round" stroke-linecap="round"` : ""}/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath><g clip-path="url(#c)"><rect width="100" height="100" fill="${a.backdrop}"/>${body}</g></svg>`;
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
