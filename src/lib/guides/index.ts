import { nights } from "./nights";
import { shareShifts } from "./shareShifts";
import { twoTwoThree } from "./twoTwoThree";
import type { Guide, GuideId, GuideLang } from "./types";
import { FOUR_DAYS_WEEK, LONG_WEEK, NIGHTS_WEEK, OPPOSITE_WEEK, SHORT_WEEK, type Day } from "./week";
import { withChildren } from "./withChildren";
import { GUIDE_WORDS } from "./words";

export { GUIDE_WORDS } from "./words";
export type { Block, Guide, GuideId, GuideLang, GuideText } from "./types";

/** In the order they are listed. */
export const GUIDES: Guide[] = [nights, twoTwoThree, shareShifts, withChildren];
export const GUIDE_LANGS: GuideLang[] = ["en", "cs"];

/** The weeks drawn in each guide's picture. */
export const GUIDE_WEEKS: Record<GuideId, Day[][]> = {
  "nights": [NIGHTS_WEEK],
  "two-two-three": [LONG_WEEK, SHORT_WEEK],
  "share-shifts": [FOUR_DAYS_WEEK],
  "with-children": [OPPOSITE_WEEK],
};

export const guidePath = (g: Guide, lang: GuideLang) => `${GUIDE_WORDS[lang].path}/${g[lang].slug}`;
export const guideBySlug = (lang: GuideLang, slug: string) => GUIDES.find((g) => g[lang].slug === slug);

/** Every address with a guide on it, for the sitemap: the list and the guides, per language. */
export const guidePaths = (lang: GuideLang) => [GUIDE_WORDS[lang].path, ...GUIDES.map((g) => guidePath(g, lang))];

/** The same page in the other language, for hreflang. */
export function guideAlternates(path: string): Partial<Record<GuideLang | "x-default", string>> | undefined {
  for (const lang of GUIDE_LANGS) {
    const i = guidePaths(lang).indexOf(path);
    if (i >= 0) return { en: guidePaths("en")[i], cs: guidePaths("cs")[i], "x-default": guidePaths("en")[i] };
  }
}

/** Czech: a one-letter word never stays alone at the end of a line. */
export const tidy = (text: string, lang: GuideLang) =>
  lang === "cs" ? text.replace(/(?<=^|[\s(„])([ksvzouai]) /gi, "$1\u00a0") : text;
