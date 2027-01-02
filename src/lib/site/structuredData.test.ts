import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ORIGIN, PROFILES } from "../agents/facts";
import { BRAND } from "../brand";
import { LADDER_PRICES, primaryCurrency } from "../domain/priceLadder";
import { INTENT_LINKS, intentMeta } from "../intentPages";
import { siteAlternates, siteT, SITE_LANG_INFO, SITE_LANGS } from ".";
import { INFO_PAGES } from "./infoPages";
import { infoGraph, landingGraph, searchPageGraph, type Graph, type GraphNode } from "./structuredData";

const LANDING = readFileSync("src/components/landing/Landing.tsx", "utf8");
/** The questions as Landing.tsx has them: { q: t("…"), a: t("…") }. */
const QUESTIONS = [...LANDING.matchAll(/\{ q: t\(("(?:[^"\\]|\\.)*")\), a: t\(("(?:[^"\\]|\\.)*")\) \}/g)].map((m) => ({ q: JSON.parse(m[1]) as string, a: JSON.parse(m[2]) as string }));
const faqs = (lang: (typeof SITE_LANGS)[number]) => QUESTIONS.map((f) => ({ q: siteT(lang)(f.q), a: siteT(lang)(f.a) }));

const graphs: [string, Graph][] = [
  ...SITE_LANGS.map((l): [string, Graph] => [SITE_LANG_INFO[l].path, landingGraph(l, "What it is", faqs(l))]),
  ...SITE_LANGS.flatMap((l) => INFO_PAGES.map((p): [string, Graph] => [`${l} ${p}`, infoGraph(l, p, "Title", "Words")])),
  ...INTENT_LINKS.map((l): [string, Graph] => [l.href, searchPageGraph(l.href, intentMeta(l.href, l.label, "Words"))]),
];
const node = (g: Graph, type: string) => g["@graph"].find((n) => n["@type"] === type) as GraphNode & Record<string, never>;
/** Every object in the graph, however deep. */
const all = (v: unknown): GraphNode[] => (v && typeof v === "object" ? [...(Array.isArray(v) ? [] : [v as GraphNode]), ...Object.values(v).flatMap(all)] : []);

describe("structured data (WCW-264)", () => {
  it.each(graphs)("%s: one graph, every @id it points to is in it once", (_, g) => {
    const ids = g["@graph"].map((n) => n["@id"]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^https:\/\/wecanwhen\.app\/[\w/-]*#\w+$/);
    const refs = all(g["@graph"]).filter((n) => Object.keys(n).join() === "@id").map((n) => n["@id"]);
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.filter((r) => !ids.includes(r))).toEqual([]);
  });
  it.each(graphs)("%s: nothing we don't know or that isn't true", (_, g) => {
    const text = JSON.stringify(g);
    expect(text).not.toMatch(/"(aggregateRating|review|address|founder|foundingDate|legalName)"|"(Product|Review|AggregateRating|LocalBusiness)"/);
    expect(text).not.toMatch(/undefined|null|localhost/);
  });
  it("the organization has our checked profiles, our mailbox and a logo of the size it says", () => {
    const org = node(graphs[0][1], "Organization") as unknown as { sameAs: string[]; email: string; logo: { url: string; width: number; height: number } };
    expect(org.sameAs).toEqual([...PROFILES]);
    expect(org.email).toBe(BRAND.contactEmail);
    const png = readFileSync(`public${org.logo.url.slice(ORIGIN.length)}`);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([org.logo.width, org.logo.height]);
  });
  it.each(SITE_LANGS)("%s landing: the offers are the prices of the ladder", (lang) => {
    const cur = primaryCurrency(lang);
    const app = node(landingGraph(lang, "", []), "WebApplication") as unknown as { offers: { price: string; priceCurrency: string }[]; image: { url: string } };
    expect(app.offers.map((o) => Number(o.price))).toEqual([0, LADDER_PRICES[cur].monthly, LADDER_PRICES[cur].foundingAnnual, LADDER_PRICES[cur].annual]);
    expect(app.offers.every((o) => o.priceCurrency === cur)).toBe(true);
    const png = readFileSync(`public${app.image.url.slice(ORIGIN.length)}`);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
  it.each(SITE_LANGS)("%s landing: the questions are the ones on the page", (lang) => {
    expect(QUESTIONS.length).toBe(LANDING.match(/\{ q: t\(/g)?.length);
    const faq = node(landingGraph(lang, "", faqs(lang)), "FAQPage") as unknown as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(faq.mainEntity.map((x) => ({ q: x.name, a: x.acceptedAnswer.text }))).toEqual(faqs(lang));
    // The page and the graph read the same list.
    expect(LANDING).toMatch(/<JsonLd data=\{landingGraph\(lang, t\(.+\), faqs\)\}/);
    expect(LANDING).toContain("{faqs.map((f) => (");
  });
  it.each(INTENT_LINKS.map((l) => l.href))("%s sends its own metadata", (href) => {
    const src = readFileSync(`src/app${href}/page.tsx`, "utf8");
    expect(src).toContain(`<SearchPageJsonLd path="${href}" metadata={metadata} />`);
  });
  it("every page names its Markdown copy", () => {
    expect(siteAlternates("en").types).toEqual({ "text/markdown": "/index.md" });
    expect(siteAlternates("cs").types).toEqual({ "text/markdown": "/cs.md" });
    expect(intentMeta("/couples-planner", "", "").alternates?.types).toEqual({ "text/markdown": "/couples-planner.md" });
    expect(readFileSync("src/app/shifts/page.tsx", "utf8")).toContain('types: { "text/markdown": mdPath("/shifts") }');
  });
});
