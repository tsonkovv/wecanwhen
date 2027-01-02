import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Go } from "@/components/landing/Go";
import { JsonLd } from "@/components/landing/JsonLd";
import { LegalPage } from "@/components/landing/LegalPage";
import { SiteLangBoot } from "@/components/landing/SiteLangBoot";
import { BRAND } from "@/lib/brand";
import { OFFER } from "@/lib/domain/offer";
import { ogImage } from "@/lib/shareMeta";
import { siteT, SITE_LANG_INFO, type SiteLang, type SiteT } from "@/lib/site";
import { infoAlternates, infoPath, mdPath, type InfoPage } from "@/lib/site/infoPages";
import { infoGraph } from "@/lib/site/structuredData";

/**
 * About and Contact (WCW-264), one page each in every website language. Short pages of text in the
 * website's look; what they say is already on the landing, in the privacy policy or in the terms.
 */

/** Title, description, hreflang, the Markdown copy and the link preview, for both pages. */
export function infoMetadata(lang: SiteLang, page: InfoPage, title: string, description: string): Metadata {
  const path = infoPath(lang, page);
  const full = `${title} · ${BRAND.name}`;
  const image = ogImage("landing", lang);
  return {
    title,
    description,
    alternates: { canonical: path, languages: infoAlternates(path)!, types: { "text/markdown": mdPath(path) } },
    robots: { index: true, follow: true },
    openGraph: { type: "website", url: path, siteName: BRAND.name, locale: SITE_LANG_INFO[lang].og, title: full, description, images: [{ url: image, width: 1200, height: 630, alt: BRAND.name }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

/** The sheet both pages stand on. English has no SiteLangBoot: that one sends a Czech browser to the Czech landing. */
export function InfoSheet({ lang, page, title, description, intro, children }: { lang: SiteLang; page: InfoPage; title: string; description: string; intro: ReactNode; children: ReactNode }) {
  return (
    <>
      {lang !== "en" && <SiteLangBoot lang={lang} />}
      <JsonLd data={infoGraph(lang, page, title, description)} />
      <LegalPage lang={lang} title={title} intro={intro}>{children}</LegalPage>
    </>
  );
}

const about = (t: SiteT) => t("A private planner for couples, households, friends, families and trips: what it does, what it costs and where your data is.");
export function aboutMetadata(lang: SiteLang) {
  const t = siteT(lang);
  return infoMetadata(lang, "about", t("About"), about(t));
}

export function AboutPage({ lang }: { lang: SiteLang }) {
  const t = siteT(lang);
  const home = SITE_LANG_INFO[lang].path;
  return (
    <InfoSheet lang={lang} page="about" title={t("About {name}", { name: BRAND.name })} description={about(t)} intro={
      <p className="lp-lead">{t("One of you works nights, the other days. Your calendars never line up, and “when are you off?” takes a week of messages. WeCanWhen finds the time you share and keeps your plans in one place.")}</p>
    }>
      <section>
        <h2>{t("Who it’s for")}</h2>
        <p>{t("A private planner for couples, households, friends, families and trips. It’s made for weeks that don’t match: different shifts, nights, rotas that keep changing.")}</p>
      </section>
      <section>
        <h2>{t("What you can do with it")}</h2>
        <ul>
          <li>{t("Send a free-time link. The others mark when they’re free in their browser, with no app and no account, and send the time you share back to you.")}</li>
          <li>{t("Share a space: one calendar, polls, lists and costs that everyone in it can see.")}</li>
        </ul>
      </section>
      <section>
        <h2>{t("What it costs")}</h2>
        <p>{t("The Free plan costs nothing: {spaces} shared spaces, one for up to {big} people and one for {small}. Pro adds more room and extras for one shared space. One person pays, everyone in the space gets Pro.", { spaces: OFFER.free.spaces, big: OFFER.free.bigSpace, small: OFFER.free.smallSpace })}</p>
        <p>{t("Pro is how we earn money. No ads, and your data is never sold.")} <Link href={`${home}#pricing`}>{t("See the prices")}</Link></p>
      </section>
      <section>
        <h2>{t("Where your data is")}</h2>
        <p>{t("With an account, your spaces are stored in the EU (Frankfurt, Germany) and only their members see them. Without an account, what you add stays on your device.")} {t("You can export or delete all of it yourself, in Settings.")}</p>
      </section>
      <section>
        <p>{t("Do you have a question?")} <Link href={infoPath(lang, "contact")}>{t("Write to us")}</Link></p>
        <div className="lp-cta-row">
          <Link href="/t" className="lp-btn"><Go>{t("Make my free-time link")}</Go></Link>
        </div>
      </section>
    </InfoSheet>
  );
}
