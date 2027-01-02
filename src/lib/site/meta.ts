import type { Metadata } from "next";
import { BRAND } from "../brand";
import { ogImage } from "../shareMeta";
import { siteAlternates, siteT, SITE_LANG_INFO, type SiteLang } from ".";

/** Title, description, social card and hreflang links of the landing in one language. */
export function landingMetadata(lang: SiteLang): Metadata {
  const t = siteT(lang);
  // Same words as the hero (site brief 2026-12-19), so a shared link previews what the page says.
  const title = `${BRAND.name} · ${t("Different shifts. Same life.")}`;
  return {
    title: { absolute: title },
    description: t("WeCanWhen finds when you and your partner are both free, night shifts included. Send one link, no app, no account."),
    alternates: siteAlternates(lang),
    openGraph: {
      type: "website",
      url: SITE_LANG_INFO[lang].path,
      siteName: BRAND.name,
      locale: SITE_LANG_INFO[lang].og,
      title,
      description: t("Find when you’re both free, night shifts included. One link, no app, no account. Free to start."),
      images: [{ url: ogImage("landing", lang), width: 1200, height: 630, alt: `${BRAND.name}: ${t("Different shifts. Same life.")}` }],
    },
    twitter: { card: "summary_large_image", images: [ogImage("landing", lang)] },
  };
}
