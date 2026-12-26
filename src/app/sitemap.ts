import type { MetadataRoute } from "next";
import { GUIDE_LANGS, guideAlternates, guidePaths } from "../lib/guides";
import { INTENT_LINKS, INTENT_PAGES_INDEXED } from "../lib/intentPages";
import { legalNoIndex } from "../lib/legal";
import { SITE_LANG_INFO, SITE_LANGS } from "../lib/site/t";

// Search Console (tool stack Phase 1a, WCW-193): sitemap.xml with hreflang alternates for the
// landing in every language and the guides in English and Czech. public/sitemap.txt lists the same pages (sitemap.test.ts keeps them equal).
export const dynamic = "force-static";

const ORIGIN = "https://wecanwhen.app";
const abs = (path: string) => ORIGIN + (path === "/" ? "/" : path);

export function sitemapPaths(): string[] {
  return [
    ...SITE_LANGS.map((l) => SITE_LANG_INFO[l].path),
    "/t",
    ...(INTENT_PAGES_INDEXED ? INTENT_LINKS.map((l) => l.href) : []),
    ...GUIDE_LANGS.flatMap(guidePaths),
    ...(legalNoIndex ? [] : ["/privacy", "/terms"]),
  ];
}

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { ...Object.fromEntries(SITE_LANGS.map((l) => [l, abs(SITE_LANG_INFO[l].path)])), "x-default": abs("/") };
  const landings = new Set<string>(SITE_LANGS.map((l) => SITE_LANG_INFO[l].path));
  const twins = (path: string) => {
    const guide = guideAlternates(path);
    return landings.has(path) ? languages : guide && Object.fromEntries(Object.entries(guide).map(([l, p]) => [l, abs(p)]));
  };
  return sitemapPaths().map((path) => ({
    url: abs(path),
    changeFrequency: landings.has(path) || path === "/t" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : landings.has(path) || path === "/t" ? 0.8 : 0.5,
    ...(twins(path) ? { alternates: { languages: twins(path) } } : {}),
  }));
}
