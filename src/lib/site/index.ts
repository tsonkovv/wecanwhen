import cs from "./messages/cs.json";
import pl from "./messages/pl.json";
import uk from "./messages/uk.json";
import bg from "./messages/bg.json";
import { mdPath } from "./infoPages";
import { makeT, SITE_LANG_INFO, SITE_LANGS, type SiteDict, type SiteLang } from "./t";

export * from "./t";

/** Server side only (pages and server components): every language's file is imported here. */
const DICTS: Record<SiteLang, SiteDict> = { en: {}, cs, pl, uk, bg };

export const siteDict = (lang: SiteLang): SiteDict => DICTS[lang];
export const siteT = (lang: SiteLang) => makeT(DICTS[lang]);

/** hreflang alternates for a landing page: every language (language only, not region: en-GB would aim the English page at the UK alone), English as the default. And its Markdown copy (WCW-264). */
export const siteAlternates = (lang: SiteLang) => ({
  canonical: SITE_LANG_INFO[lang].path,
  languages: { ...Object.fromEntries(SITE_LANGS.map((l) => [l, SITE_LANG_INFO[l].path])), "x-default": "/" },
  types: { "text/markdown": mdPath(SITE_LANG_INFO[lang].path) },
});
