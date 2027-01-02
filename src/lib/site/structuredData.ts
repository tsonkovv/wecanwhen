import type { Metadata } from "next";
import { ORIGIN, PROFILES } from "../agents/facts";
import { BRAND } from "../brand";
import { OFFER } from "../domain/offer";
import { LADDER_PRICES, primaryCurrency } from "../domain/priceLadder";
import { INTENT_LINKS } from "../intentPages";
import { ogImage } from "../shareMeta";
import { infoPath, type InfoPage } from "./infoPages";
import { landingMetadata } from "./meta";
import { SITE_LANG_INFO, SITE_LANGS, type SiteLang } from "./t";

/**
 * What a page is, for search engines and AI agents (schema.org, WCW-264): one @graph per page, in which
 * the organization, the website and the app always have the same @id. Only what the page itself says:
 * no ratings, no address, no legal name.
 */
export type GraphNode = Record<string, unknown>;
export interface Graph { "@context": "https://schema.org"; "@graph": GraphNode[] }

const ORG = { "@id": `${ORIGIN}/#organization` };
const SITE = { "@id": `${ORIGIN}/#website` };
const APP = { "@id": `${ORIGIN}/#app` };
const abs = (path: string) => ORIGIN + path;

const organization = (): GraphNode => ({
  "@type": "Organization",
  ...ORG,
  name: BRAND.name,
  url: abs("/"),
  logo: { "@type": "ImageObject", url: abs("/brand/icon-1024.png"), width: 1024, height: 1024 },
  description: BRAND.description,
  email: BRAND.contactEmail,
  contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: BRAND.contactEmail },
  sameAs: [...PROFILES],
});

const website = (): GraphNode => ({
  "@type": "WebSite",
  ...SITE,
  name: BRAND.name,
  url: abs("/"),
  inLanguage: SITE_LANGS.map((l) => SITE_LANG_INFO[l].tag),
  publisher: ORG,
});

const webPage = (lang: SiteLang, path: string, type: string, name: string, description: string, more: GraphNode = {}): GraphNode => ({
  "@type": type,
  "@id": `${abs(path)}#webpage`,
  url: abs(path),
  name,
  description,
  inLanguage: SITE_LANG_INFO[lang].tag,
  isPartOf: SITE,
  publisher: ORG,
  ...more,
});

const graph = (...nodes: GraphNode[]): Graph => ({ "@context": "https://schema.org", "@graph": [organization(), website(), ...nodes] });

/** The landing in one language: the app with its real offers, and the questions the page shows. */
export function landingGraph(lang: SiteLang, description: string, faqs: readonly { q: string; a: string }[]): Graph {
  const home = SITE_LANG_INFO[lang].path;
  const meta = landingMetadata(lang);
  const cur = primaryCurrency(lang);
  const inLanguage = SITE_LANG_INFO[lang].tag;
  return graph(
    webPage(lang, home, "WebPage", (meta.title as { absolute: string }).absolute, meta.description!, { mainEntity: APP }),
    {
      "@type": "WebApplication",
      ...APP,
      name: BRAND.name,
      url: abs(home),
      inLanguage,
      description,
      applicationCategory: "LifestyleApplication",
      operatingSystem: "Any (web app, installs to the home screen)",
      image: { "@type": "ImageObject", url: abs(ogImage("landing", lang)), width: 1200, height: 630 },
      publisher: ORG,
      // The real offer (site brief 2026-12-19: not just "0 EUR" while Pro is sold): Free, and Pro
      // per shared space, in the currency this language's page leads with (WCW-D97).
      offers: [
        { "@type": "Offer", name: "Free", price: "0", priceCurrency: cur },
        { "@type": "Offer", name: "Pro monthly, per shared space", price: LADDER_PRICES[cur].monthly.toFixed(2), priceCurrency: cur },
        { "@type": "Offer", name: "Pro yearly, founding price, per shared space", price: LADDER_PRICES[cur].foundingAnnual.toFixed(2), priceCurrency: cur, priceValidUntil: OFFER.founding.ends },
        { "@type": "Offer", name: "Pro yearly, per shared space, for groups that start later", price: LADDER_PRICES[cur].annual.toFixed(2), priceCurrency: cur },
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${abs(home)}#faq`,
      inLanguage,
      isPartOf: { "@id": `${abs(home)}#webpage` },
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  );
}

/** About and Contact, in the title and description the page itself has. */
export function infoGraph(lang: SiteLang, page: InfoPage, title: string, description: string): Graph {
  return graph(webPage(lang, infoPath(lang, page), page === "about" ? "AboutPage" : "ContactPage", title, description, { mainEntity: ORG }));
}

export type SearchPath = (typeof INTENT_LINKS)[number]["href"];

/** A search page (/shifts and the other four), with the same title and description as its metadata. */
export function searchPageGraph(path: SearchPath, metadata: Metadata): Graph {
  const crumbs = `${abs(path)}#breadcrumb`;
  return graph(
    webPage("en", path, "WebPage", String(metadata.title), String(metadata.description), { breadcrumb: { "@id": crumbs } }),
    {
      "@type": "BreadcrumbList",
      "@id": crumbs,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: BRAND.name, item: abs("/") },
        { "@type": "ListItem", position: 2, name: INTENT_LINKS.find((l) => l.href === path)!.label, item: abs(path) },
      ],
    },
  );
}
