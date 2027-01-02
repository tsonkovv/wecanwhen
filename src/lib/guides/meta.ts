import type { Metadata } from "next";
import { BRAND } from "../brand";
import { mdPath } from "../site/infoPages";
import { SITE_LANG_INFO } from "../site/t";
import { GUIDE_WORDS, guideAlternates, guidePath, type Guide, type GuideLang } from ".";

function metaOf(path: string, lang: GuideLang, title: string, description: string, image: string, type: "article" | "website" = "article"): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path, languages: guideAlternates(path), types: { "text/markdown": mdPath(path) } },
    robots: { index: true, follow: true },
    openGraph: { siteName: BRAND.name, title, description, url: path, type, locale: SITE_LANG_INFO[lang].og, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export const guideImage = (g: Guide, lang: GuideLang) => `/og/guide-${g.id}-${lang}.jpg`;
export const guideMeta = (g: Guide, lang: GuideLang) => metaOf(guidePath(g, lang), lang, g[lang].title, g[lang].description, guideImage(g, lang));
export const guideListMeta = (lang: GuideLang) =>
  metaOf(GUIDE_WORDS[lang].path, lang, GUIDE_WORDS[lang].title, GUIDE_WORDS[lang].description, lang === "en" ? "/og/landing.png" : `/og/landing-${lang}.png`, "website");
