import { SITE_LANG_INFO, SITE_LANGS, type SiteLang } from "./t";

/** About and Contact (WCW-264): one page each in every website language, English at /about, Czech at /cs/about. */
export const INFO_PAGES = ["about", "contact"] as const;
export type InfoPage = (typeof INFO_PAGES)[number];

export const infoPath = (lang: SiteLang, page: InfoPage) => (lang === "en" ? `/${page}` : `${SITE_LANG_INFO[lang].path}/${page}`);
export const infoPaths = (): string[] => SITE_LANGS.flatMap((l) => INFO_PAGES.map((p) => infoPath(l, p)));
/** The same page in every language, for hreflang; null for any other path. */
export function infoAlternates(path: string): Record<string, string> | null {
  const page = INFO_PAGES.find((p) => SITE_LANGS.some((l) => infoPath(l, p) === path));
  return page ? { ...Object.fromEntries(SITE_LANGS.map((l) => [l, infoPath(l, page)])), "x-default": infoPath("en", page) } : null;
}
/** The address of a page's Markdown copy (scripts/agent-markdown.mjs writes it). */
export const mdPath = (path: string) => (path === "/" ? "/index.md" : `${path}.md`);
