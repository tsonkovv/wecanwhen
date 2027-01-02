import { msg } from "./i18n";
import { INK, OCHRE, PAPER, ROSE, SAGE, TEAL, VERMILION, cut, cut2, e, f, f2, quills, shoulders } from "./avatarInk";
import { NIGHT_PRINTS } from "./avatarsNight";
import { isProAvatar, type AvatarId } from "./domain/avatars";

export { mirror } from "./avatarInk";
export { AVATAR_IDS, PRO_AVATAR_IDS, cleanAvatar, isProAvatar, type AvatarId } from "./domain/avatars";

/**
 * Drawn profile pictures (WCW-107, WCW-218): original animals printed like linocuts.
 * Sixteen are for everyone; the ten night prints (avatarsNight.ts) are part of Pro. A person's pick syncs as a short key ("fox", "owl").
 *
 * The look follows the app's paper cards and stamps: two inks (a deep navy and one
 * spot colour per animal) on a tinted paper disc, details cut out of the ink in the
 * paper colour, and a light grain where the roller missed. Each portrait carries its
 * own backdrop, so contrast is the same in every Style, light or dark.
 * Plain paths in a 100×100 box: the whole set is a few KB.
 */
export interface AvatarArt { id: AvatarId; name: string; backdrop: string; body: string }

/** The prints everyone can pick, in picker order. */
export const DAY_PRINTS: readonly AvatarArt[] = [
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
  {
    id: "dog", name: msg("Dog"), backdrop: "#DDE6EE",
    body:
      shoulders(VERMILION, 83) +
      f("M50 24C66 24 74 34 75 48C76 66 66 82 50 82C34 82 24 66 25 48C26 34 34 24 50 24Z", PAPER) +
      f("M50 24C66 24 74 34 75 48C75 56 73 62 70 67C60 64 54 54 54 42C54 34 52 28 50 24Z", INK) +
      f2("M30 30C20 28 12 38 13 54C14 63 20 67 25 62C29 56 28 42 33 34Z", INK) +
      cut2("M20 42C18 47 18 52 19 56", 1.3) +
      f(e(39, 48, 3.2, 3.6), INK) +
      f(e(62, 48, 3.2, 3.6), PAPER) +
      f(e(62.4, 48.4, 1.9, 2.4), INK) +
      f(e(38.2, 46.6, 1), PAPER) +
      f("M43 62C43 58 57 58 57 62C57 66 53 69 50 69C47 69 43 66 43 62Z", INK) +
      cut("M50 69V72M44 74C47 76 50 75 50 72C50 75 53 76 56 74", 1.5, INK) +
      cut("M60 34L63 38M65 34L67 38", 1.3),
  },
  {
    id: "goose", name: msg("Goose"), backdrop: "#EAD9C6",
    body:
      f("M22 100C24 86 36 80 42 76C44 66 40 56 38 46C35 30 44 18 57 18C68 18 75 26 75 36C75 44 70 48 64 50C62 60 66 70 72 78C80 84 86 90 88 100Z", PAPER) +
      f("M73 30C82 31 90 35 93 40C88 44 78 45 71 43Z", VERMILION) +
      cut("M74 38C80 39 86 40 91 40", 1.2, INK) +
      f(e(63, 32, 3), INK) +
      f(e(62.2, 31, .9), PAPER) +
      f("M40 66C48 72 60 72 67 67L70 74C60 80 46 80 40 75Z", TEAL) +
      f("M44 76L38 90L47 88L50 77Z", TEAL) +
      cut("M34 92C42 96 50 96 56 92M62 88C68 92 74 92 78 90M46 26C48 24 50 23 52 23M43 34C43 36 43 38 44 40", 1.3, INK),
  },
  {
    id: "raccoon", name: msg("Raccoon"), backdrop: "#E7E3C8",
    body:
      shoulders(SAGE, 84) +
      f2("M24 44C18 30 20 20 26 18C34 19 40 25 43 31Z", INK) +
      f2("M27 36C24.5 29 25 25 27.5 23.5C31 25 34 28 36 31Z", PAPER) +
      f("M50 27C64 27 74 34 79 46L87 60C79 62 74 70 66 75C60 80 55 83 50 83C45 83 40 80 34 75C26 70 21 62 13 60L21 46C26 34 36 27 50 27Z", INK) +
      f2("M47 42C38 39 28 43 23 51C30 47 40 46 46 50Z", PAPER) +
      f2("M20 61C28 68 38 68 44 62L50 56V83C45 82 40 79 35 74C29 71 25 65 20 61Z", PAPER) +
      f2(e(37, 54.5, 3.6), PAPER) +
      f2(e(37.4, 54.9, 2.2), INK) +
      f("M44.5 69C44.5 66 55.5 66 55.5 69C55.5 72 52 74.5 50 74.5C48 74.5 44.5 72 44.5 69Z", INK) +
      cut("M50 74.5V77M46 78C48 79.5 50 78.5 50 77C50 78.5 52 79.5 54 78", 1.2, INK) +
      cut("M50 31V40M45.5 32L46.5 37M54.5 32L53.5 37", 1.3),
  },
  {
    id: "mouse", name: msg("Mouse"), backdrop: "#D9E6DC",
    body:
      shoulders(OCHRE, 84) +
      f2(e(25, 35, 15.5), INK) +
      f2(e(25.5, 36, 9.5), ROSE) +
      f("M50 32C64 32 74 42 74 55C74 66 62 76 50 85C38 76 26 66 26 55C26 42 36 32 50 32Z", INK) +
      f2(e(39.5, 54, 3.4, 3.8), PAPER) +
      f2(e(40, 54.6, 2, 2.5), INK) +
      f(e(50, 79.5, 4.2, 3.4), ROSE) +
      cut2("M44 74L26 71M44 77L27 79", 1, PAPER) +
      cut2("M20 72L26 71M21 80L27 79", 1, INK) +
      cut("M46 38L47 43M50 36.5V42M54 38L53 43", 1.3) +
      cut2("M33 64C35 67 38 69 40 71", 1.2),
  },
  {
    id: "rooster", name: msg("Rooster"), backdrop: "#DDE3F0",
    body:
      f("M40 30C36 24 34 16 39 13C43 12 45 16 46 19C46 12 50 8 54 10C58 12 57 17 57 20C60 15 65 14 68 18C70 22 66 28 62 32Z", VERMILION) +
      f("M20 100C22 84 32 74 36 62C34 50 34 40 40 32C46 26 58 25 65 31C71 37 71 47 68 55C68 66 78 76 82 100Z", PAPER) +
      f("M68 40L87 46L68 51Z", OCHRE) +
      f("M64 51C70 51 73 57 71 63C69 68 64 67 63 62C62 58 62 54 64 51Z", VERMILION) +
      f(e(58.5, 40, 5.4), VERMILION) +
      f(e(58.5, 40, 3.2), PAPER) +
      f(e(58.8, 40.2, 2), INK) +
      f("M20 100C23 88 30 80 35 74L38 82L44 75L48 84L54 76L58 85L64 77L69 84L74 78C78 85 81 92 82 100Z", INK) +
      cut("M44 60L46 65L48 60M52 64L54 69L56 64M40 67L42 71L44 67M46 71L47.5 74L50 71", 1.3, INK) +
      cut("M32 90L35 95L38 90M44 91L47 96L50 91M56 91L59 96L62 91M68 90L71 95L74 90", 1.3) +
      cut("M43 36C41.5 40 41 45 41.5 49", 1.3, INK),
  },
  {
    id: "tortoise", name: msg("Tortoise"), backdrop: "#F1DDC4",
    body:
      f("M6 100C6 62 24 42 50 42C76 42 94 62 94 100Z", INK) +
      cut("M36 47L30 62L12 72M64 47L70 62L88 72M30 62L36 74M70 62L64 74M14 88L26 84M86 88L74 84", 2, OCHRE) +
      f("M50 24C64 24 71 33 71 46C71 60 64 72 50 72C36 72 29 60 29 46C29 33 36 24 50 24Z", SAGE) +
      f("M34 76C40 70 60 70 66 76C68 86 66 94 66 100H34C34 94 32 86 34 76Z", SAGE) +
      f2(e(38.5, 44, 5, 5.2), PAPER) +
      f2(e(39.3, 45, 3, 3.4), INK) +
      f2(e(38.4, 43.4, 1), PAPER) +
      cut("M39 59C44 64 56 64 61 59", 1.8, INK) +
      f2(e(47.4, 53, .9, 1.2), INK) +
      cut("M46 30L50 34L54 30M40 83C46 86 54 86 60 83M39 91C46 94 54 94 61 91", 1.4, INK),
  },
];

export const AVATARS: readonly AvatarArt[] = [...DAY_PRINTS, ...NIGHT_PRINTS];

/** The art for a stored key, or undefined for none / an unknown key from a newer app. */
export const avatarArt = (id: string | null | undefined): AvatarArt | undefined =>
  id ? AVATARS.find((a) => a.id === id) : undefined;

/** Gold foil: a few light bands across the whole print, so every gold part catches the same light. */
const FOIL = `<linearGradient id="au" gradientUnits="userSpaceOnUse" x1="8" y1="4" x2="92" y2="96"><stop offset="0" stop-color="#FBE9B0"/><stop offset=".3" stop-color="#D9A441"/><stop offset=".48" stop-color="#FFF3CC"/><stop offset=".66" stop-color="#C98B2C"/><stop offset="1" stop-color="#F3D58A"/></linearGradient>`;
/** The gold edge of a night print. It covers the paper's rim, so no dark line shows on a light page. */
const RING = `<circle cx="50" cy="50" r="48.8" fill="none" stroke="url(#au)" stroke-width="2.6"/>`;

/** Stand-alone SVG markup (a round print with grain), for image sources, previews and tests. */
export function avatarSvg(id: string, size = 64): string {
  const a = avatarArt(id);
  if (!a) return "";
  const night = isProAvatar(a.id);
  // Grain: fractal noise knocks small specks out of the ink, like a hand-rolled print.
  const grain = `<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${a.id.length * 7}"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -3 ${night ? 2.85 : 2.65}"/><feComposite in="SourceGraphic" operator="in"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><defs><clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath>${grain}${night ? FOIL : ""}</defs><g clip-path="url(#c)"><rect width="100" height="100" fill="${a.backdrop}"/><g filter="url(#g)">${a.body}</g></g>${night ? RING : ""}</svg>`;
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
