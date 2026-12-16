import type { Metadata } from "next";
import { BRAND } from "../brand";
import { siteAlternates, siteT, SITE_LANG_INFO, type SiteLang } from ".";

/** Title, description, social card and hreflang links of the landing in one language. */
export function landingMetadata(lang: SiteLang): Metadata {
  const t = siteT(lang);
  const title = `${BRAND.name} · ${t("Find time. Make plans. Do life together.")}`;
  return {
    title: { absolute: title },
    description: t("A shared-life planner for couples, households, friends, families and trips. Find the time you’re all actually free and turn it into plans. Free, private, no app store needed."),
    alternates: siteAlternates(lang),
    openGraph: {
      type: "website",
      url: SITE_LANG_INFO[lang].path,
      siteName: BRAND.name,
      locale: SITE_LANG_INFO[lang].og,
      title,
      description: t("Finally out of the group chat. Share schedules, plan together, split costs."),
      images: [{ url: "/og/landing.png", width: 1200, height: 630, alt: `${BRAND.name}: ${BRAND.tagline}` }],
    },
    twitter: { card: "summary_large_image", images: ["/og/landing.png"] },
  };
}
