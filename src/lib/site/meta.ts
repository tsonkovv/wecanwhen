import type { Metadata } from "next";
import { BRAND } from "../brand";
import { ogImage } from "../shareMeta";
import { siteAlternates, siteT, SITE_LANG_INFO, type SiteLang } from ".";

/** Title, description, social card and hreflang links of the landing in one language. */
export function landingMetadata(lang: SiteLang): Metadata {
  const t = siteT(lang);
  // A shared link previews the hero’s own headline (site brief 2026-12-19, new words WCW-D147). Search results get what the
  // page does, in the words people search with (WCW-240): the headline alone doesn’t say it.
  const title = `${BRAND.name} · ${t("You live together. You pass in the doorway.")}`;
  return {
    title: { absolute: `${t("Find when you’re both free, even on shifts")} · ${BRAND.name}` },
    description: t("Different shifts? Tap your free times and send one link. Your partner taps theirs, sends it back and you both see the overlap. No app, no account."),
    alternates: siteAlternates(lang),
    openGraph: {
      type: "website",
      url: SITE_LANG_INFO[lang].path,
      siteName: BRAND.name,
      locale: SITE_LANG_INFO[lang].og,
      title,
      description: t("Find when you’re both free, night shifts included. One link, no app, no account. Free to start."),
      images: [{ url: ogImage("landing", lang), width: 1200, height: 630, alt: `${BRAND.name}: ${t("You live together. You pass in the doorway.")}` }],
    },
    twitter: { card: "summary_large_image", images: [ogImage("landing", lang)] },
  };
}
