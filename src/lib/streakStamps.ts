import { INK, OCHRE, PAPER, SAGE, TEAL, VERMILION, cut, cut2, e, f, f2 } from "./avatarInk";
import type { RewardId } from "./domain/logStreak";
import { msg } from "./i18n";

/**
 * The stamps a logging streak earns (WCW-222), printed like the profile pictures: a deep navy and a
 * few spot colours on tinted paper, details cut out of the ink. They tell one small story, from a
 * sprout to the oak it grows into. Plain paths in a 100×100 box; no gold, which is Pro's (WCW-218).
 */
export interface StampArt { name: string; paper: string; body: string }

const mug = (x: number, y: number, fill: string, side: 1 | -1) => {
  const h = side === 1 ? x + 30 : x;
  return (
    cut(`M${h} ${y + 8}C${h + side * 12} ${y + 6} ${h + side * 12} ${y + 24} ${h - side * 2} ${y + 23}`, 4.6, fill) +
    f(`M${x} ${y}H${x + 30}V${y + 24}C${x + 30} ${y + 31} ${x + 26} ${y + 34} ${x + 20} ${y + 34}H${x + 10}C${x + 4} ${y + 34} ${x} ${y + 31} ${x} ${y + 24}Z`, fill)
  );
};
const steam = (x: number, y: number) => cut(`M${x} ${y}C${x - 5} ${y - 6} ${x + 5} ${y - 11} ${x} ${y - 18}`, 2.6, INK);

export const STAMPS: Record<RewardId, StampArt> = {
  sprout: {
    name: msg("Sprout"), paper: "#DCE6E0",
    body:
      f(e(50, 44, 31), OCHRE) +
      f("M0 100V84C16 74 34 71 50 71C66 71 84 74 100 84V100Z", INK) +
      cut("M12 90C20 86 28 84 36 83M64 83C72 84 80 86 88 90M42 92C48 90 54 90 60 92", 1.6) +
      f("M47.6 74C48.6 62 48.4 54 47 45L53 45C51.6 54 51.4 62 52.4 74Z", INK) +
      f("M49 48C31 50 17 38 15 18C34 15 50 28 49 48Z", SAGE) +
      f("M51 43C52 26 65 14 85 15C87 34 73 47 51 43Z", SAGE) +
      cut("M46 44C39 36 31 28 23 23M37 35L36 27M31 30L25 31", 1.7) +
      cut("M55 39C62 32 70 25 78 21M64 31L65 24M71 26L77 28", 1.7),
  },
  cups: {
    name: msg("Two cups"), paper: "#F0D7C8",
    body:
      f("M0 100V84H100V100Z", INK) +
      cut("M8 91H40M52 91H92M20 96H70", 1.4) +
      mug(16, 50, VERMILION, -1) + mug(54, 50, TEAL, 1) +
      cut("M20 58H42M20 63H42", 1.7) +
      cut("M58 60C61 56 63 56 66 60C69 64 71 64 74 60C76 57 78 57 80 59", 1.8) +
      steam(26, 42) + steam(36, 38) + steam(64, 38) + steam(74, 42),
  },
  lantern: {
    name: msg("Lantern"), paper: "#E9DCC4",
    body:
      cut("M50 6V1M26 14L20 7M74 14L80 7M12 34L3 31M88 34L97 31M12 62L3 66M88 62L97 66", 3, OCHRE) +
      f(e(50, 51, 33), OCHRE) +
      cut("M40 23C40 11 60 11 60 23", 3.4, INK) +
      f("M33 30L42 21H58L67 30V35H33Z", INK) +
      f("M36 35H64L69 74H31Z", PAPER) +
      f("M33 35H38L35.5 74H30ZM67 35H62L64.5 74H70ZM48.6 35H51.4V46H48.6Z", INK) +
      f("M50 43C58 52 60 59 56 65C53 69.6 47 69.6 44 65C40 59 42 52 50 43Z", VERMILION) +
      f("M50 54C53.4 58.6 54 62 52 64.6C51 66 49 66 48 64.6C46 62 46.6 58.6 50 54Z", OCHRE) +
      f("M27 74H73V80H69L72 88H28L31 80H27Z", INK) +
      cut("M34 84H66M40 26H60", 1.6),
  },
  moon: {
    name: msg("Full moon"), paper: "#CFDDE6",
    body:
      f("M0 0H100V100H0Z", TEAL) +
      f(e(52, 40, 27), PAPER) +
      f(e(42, 33, 5, 4) + e(61, 46, 7, 5.6) + e(46, 52, 3.4, 2.8) + e(61, 28, 3, 2.4), "#E4CFA6") +
      cut("M12 18V25M8.5 21.5H15.5M88 14V20M85 17H91M14 52V56M12 54H16M90 48V52M88 50H92", 1.8) +
      f("M0 100V74C14 62 26 64 38 74C52 60 74 58 100 72V100Z", INK) +
      f("M64 77V67L71 60L78 67V77Z", INK) + f("M63 68L71 59.5L79 68L77.6 69.6L71 63L64.4 69.6Z", VERMILION) +
      f("M69 69H73.4V74H69Z", OCHRE) +
      cut("M8 86C20 78 30 80 40 88M50 82C62 74 78 74 92 82", 1.6),
  },
  table: {
    name: msg("Long table"), paper: "#F1E8D8",
    body:
      cut("M0 9C22 25 40 25 50 13C60 25 78 25 100 9", 2, INK) +
      f(e(14, 21, 4.4) + e(30, 25.4, 4.4) + e(70, 25.4, 4.4) + e(86, 21, 4.4), OCHRE) + f(e(50, 19, 4.4), VERMILION) +
      f("M0 100V46C30 40 70 40 100 46V100Z", SAGE) +
      f2(e(24, 57, 5), INK) + f2(e(14, 72, 6.6), INK) + f2(e(4, 91, 8), INK) +
      f("M37 46H63L86 100H14Z", VERMILION) +
      cut("M39.5 50H60.5M17 94H83", 1.6) +
      f2(e(41, 58, 4.6, 2.8), PAPER) + f2(e(36, 70, 6, 3.7), PAPER) + f2(e(30, 85.5, 7.6, 4.6), PAPER) +
      f("M48 63.6H52V72H48ZM47 77H53V88H47Z", PAPER) +
      f("M50 56.4C52.4 59.6 52.4 62.6 50 62.6C47.6 62.6 47.6 59.6 50 56.4ZM50 68C53 72 53 76 50 76C47 76 47 72 50 68Z", OCHRE),
  },
  oak: {
    name: msg("Old oak"), paper: "#DDE3CC",
    body:
      f(e(50, 20, 22, 17) + e(27, 35, 21, 17) + e(73, 35, 21, 17) + e(50, 40, 26, 18), SAGE) +
      f("M0 100V90C18 84 34 86 41 83C45 74 45 66 42 57L31 47L34 44L46 52L47.6 38H52.4L54 52L66 44L69 47L58 57C55 66 55 74 59 83C66 86 82 84 100 90V100Z", INK) +
      cut("M48 62C49 70 48 78 45 85M53 60C52 70 53 78 56 85", 1.5) +
      cut("M34 18C37 14 42 13 45 15M56 12C60 11 65 14 66 18M12 34C14 29 18 27 22 27M22 42C26 44 30 43 32 40M78 26C83 26 87 29 88 33M70 42C74 44 78 43 80 40M44 26C47 24 53 24 56 26", 1.8) +
      f(e(20, 51, 2.8, 3.6) + e(79, 52, 2.8, 3.6) + e(62, 27, 2.6, 3.4), VERMILION) +
      cut("M74 50V72M86 48V72", 1.4, INK) + f("M72 72H88V75.4H72Z", VERMILION) +
      cut2("M10 95C18 91 26 92 32 95", 1.5),
  },
};

/** The print of a stamp. Static artwork only: nothing a person typed ever goes into this markup. */
export const stampSvg = (id: RewardId) =>
  `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${STAMPS[id].body}</svg>`;
