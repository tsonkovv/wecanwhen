import type { MetadataRoute } from "next";
import { ORIGIN } from "../lib/agents/facts";
import { GUIDE_LANGS, guideAlternates, guidePaths } from "../lib/guides";
import { INTENT_LINKS, INTENT_PAGES_INDEXED } from "../lib/intentPages";
import { legalNoIndex } from "../lib/legal";
import { lastChanged } from "../lib/site/changed";
import { infoAlternates, infoPaths } from "../lib/site/infoPages";
import { SITE_LANG_INFO, SITE_LANGS } from "../lib/site/t";

// Search Console (tool stack Phase 1a, WCW-193): sitemap.xml with hreflang alternates for the landing,
// About and Contact in every language and the guides in English and Czech, and the day each page's words
// last changed (WCW-264). public/sitemap.txt lists the same pages (sitemap.test.ts keeps them equal).
export const dynamic = "force-static";

const abs = (path: string) => ORIGIN + path;

export function sitemapPaths(): string[] {
  return [
    ...SITE_LANGS.map((l) => SITE_LANG_INFO[l].path),
    "/t",
    ...(INTENT_PAGES_INDEXED ? INTENT_LINKS.map((l) => l.href) : []),
    ...GUIDE_LANGS.flatMap(guidePaths),
    ...infoPaths(),
    ...(legalNoIndex ? [] : ["/privacy", "/terms"]),
  ];
}

export default function sitemap(): MetadataRoute.Sitemap {
  const landings = new Set<string>(SITE_LANGS.map((l) => SITE_LANG_INFO[l].path));
  const landingAlternates = { ...Object.fromEntries(SITE_LANGS.map((l) => [l, SITE_LANG_INFO[l].path])), "x-default": "/" };
  return sitemapPaths().map((path) => {
    const alternates = landings.has(path) ? landingAlternates : guideAlternates(path) ?? infoAlternates(path);
    const lastModified = lastChanged(path);
    return {
      url: abs(path),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: landings.has(path) || path === "/t" ? "weekly" : "monthly",
      priority: path === "/" ? 1 : landings.has(path) || path === "/t" ? 0.8 : 0.5,
      ...(alternates ? { alternates: { languages: Object.fromEntries(Object.entries(alternates).map(([l, p]) => [l, abs(p)])) } } : {}),
    };
  });
}
