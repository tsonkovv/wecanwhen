import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { toMarkdown, writeMarkdown } from "./agent-markdown.mjs";

const price = { free: 0, proMonthly: 4, proYearly: 1234, proYearlyFounding: 30, lifetimeFoundingFirst: 50, lifetimeFounding: 70 };
const FACTS = {
  url: "https://wecanwhen.app/",
  languages: [{ code: "en", url: "https://wecanwhen.app/" }, { code: "cs", url: "https://wecanwhen.app/cs" }],
  plans: {
    free: { sharedSpaces: 3, peopleInBigSpace: 5, peopleInSmallSpace: 1 },
    pro: { per: "shared space", people: 9 },
    founding: { yearlyForFirstGroups: 2000, yearlyPriceStays: "while it runs", lifetimePlaces: 20, lifetimeFirstPlaces: 10, until: "2030-01-31" },
    currencyRule: "CZK in Czechia, EUR elsewhere",
    prices: { EUR: price, CZK: { ...price, proMonthly: 99 } },
  },
  help: [{ topic: "link", q: "Who sees it?", a: "Anyone with the link." }, { topic: "pro", q: "Cancel?", a: "Any time." }],
};
const html = (main, title = "A &amp; B · WeCanWhen") => `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><title>${title}</title><meta name="description" content="It&#x27;s &quot;free&quot;"/><script>if(a<b){document.write("<main>no</main>")}</script></head><body><header>Top bar</header><main>${main}</main><footer>Foot</footer></body></html>`;
const body = (main, path = "/about") => toMarkdown(html(main), path, FACTS).markdown.split("---\n\n").slice(1).join("---\n\n").trim();

describe("Markdown copies of the pages (WCW-264)", () => {
  it("starts with the title, description, address and language", () => {
    const { markdown, entry } = toMarkdown(html("<h1>Hi</h1>"), "/cs/about", FACTS);
    expect(markdown).toBe('---\ntitle: "A & B · WeCanWhen"\ndescription: "It\'s \\"free\\""\nurl: "https://wecanwhen.app/cs/about"\nlanguage: "cs"\n---\n\n# Hi\n');
    expect(entry).toEqual({ path: "/cs/about", url: "https://wecanwhen.app/cs/about", md: "https://wecanwhen.app/cs/about.md", title: "A & B · WeCanWhen", description: 'It\'s "free"', language: "cs" });
    expect(toMarkdown(html("<h1>Hi</h1>"), "/", FACTS).entry.md).toBe("https://wecanwhen.app/index.md");
  });

  it("keeps headings, text, lists, tables and questions, with absolute links", () => {
    expect(body('<h1>One</h1><p>We<!-- -->CanWhen<!-- --> is <b>new</b> (see <a href="/terms#pro">terms</a>).</p>')).toBe("# One\n\nWeCanWhen is **new** (see [terms](https://wecanwhen.app/terms#pro)).");
    expect(body('<h1>One</h1><ul><li><b>Free or busy</b><span>When, never what.</span></li><li><p>Two</p><ol><li>In</li></ol></li></ul>')).toBe("# One\n\n- **Free or busy**: When, never what.\n- Two\n  1. In");
    expect(body('<h1>One</h1><ol><li><b>Paint<small>Mon</small></b><span>A month.<em>Best: Sat</em></span></li></ol>')).toBe("# One\n\n1. **Paint (Mon)**: A month. *Best: Sat*");
    expect(body("<h1>One</h1><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1|2</td><td>3</td></tr></tbody></table>")).toBe("# One\n\n| A | B |\n| --- | --- |\n| 1\\|2 | 3 |");
    expect(body('<h1>One</h1><details name="faq"><summary>Is it free?</summary><p>Yes.</p></details>')).toBe("# One\n\n### Is it free?\n\nYes.");
    expect(body('<h1>One</h1><p>Write to <a href="mailto:a@b.app">a@b.app</a>, 2 * 3 &lt; 7</p>')).toBe("# One\n\nWrite to [a@b.app](mailto:a@b.app), 2 \\* 3 \\< 7");
  });

  it("leaves out drawings, controls, hidden notes and the example cards", () => {
    const noise = '<svg viewBox="0 0 1 1"><path d="M0"/></svg><script>x("</p>")</script><button type="button">Tap</button><p hidden="">Hidden</p><div aria-hidden="true"><p>Drawing</p></div><div class="lp-hero-app"><p>Card</p></div><section id="demo" class="lp-section lp-demo"><h2>Demo</h2></section><div class="lp-intro-pic"><a class="ac ac-evening" href="/t">Tomorrow</a></div>';
    expect(body(`<h1>One</h1>${noise}<a class="lp-btn" href="/t">Make my link \u2060<svg></svg></a>`)).toBe("# One\n\n[Make my link](https://wecanwhen.app/t)");
  });

  it("turns the price cards into one table from the facts and keeps what the plans hold", () => {
    const text = body('<h1>One</h1><section id="pricing"><h2>Ceny</h2><div class="lp-pricing"><article class="lp-plan"><h3>Free <span class="lp-plan-tag">Together</span></h3><p class="lp-price">$0</p><ul><li><svg></svg><span>Kalendář</span></li></ul><p class="lp-muted">Brzy.</p></article></div></section>', "/cs");
    expect(text).toContain("## Ceny\n\nPrices and limits, in English:\n\n| Plan | EUR | CZK |\n| --- | --- | --- |\n| Free | 0 | 0 |\n| Pro, monthly | 4 | 99 |");
    expect(text).toContain("for groups that start later | 1234 | 1234 |");
    expect(text).toContain("- Free: 3 shared spaces, one for up to 5 people and one for 1.");
    expect(text).toContain("first 2,000 groups that start by 2030-01-31. It stays the same while it runs.");
    expect(text).toMatch(/### Free\n\n- Kalendář\n\nBrzy\.$/);
    expect(text).not.toContain("$0");
  });

  it("says what Free Together does, as its week is a tool and not a text", () => {
    const text = body("<h1>When are we both free?</h1>", "/t");
    expect(text).toContain("## How it works");
    expect(text).toContain("after the #");
    expect(text).toContain("### Who sees it?\n\nAnyone with the link.");
    expect(text).not.toContain("Cancel?");
  });

  it("writes one file a page in sitemap order, then the legal pages, and stops on a page without text", () => {
    const dir = mkdtempSync(join(tmpdir(), "wcw-md-"));
    const write = (rel, text) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
    write("md/facts.json", JSON.stringify(FACTS));
    write("sitemap.xml", "<urlset><url><loc>https://wecanwhen.app/</loc></url><url><loc>https://wecanwhen.app/cs</loc></url></urlset>");
    for (const page of ["index", "cs", "cs/about", "terms", "promise"]) write(`${page}.html`, html(`<h1>${page}</h1>`));
    expect(writeMarkdown(dir).map((p) => p.path)).toEqual(["/", "/cs", "/cs/about", "/terms"]);
    expect(JSON.parse(readFileSync(join(dir, "md/index.json"), "utf8"))).toHaveLength(4);
    expect(readFileSync(join(dir, "md/cs/about.markdown"), "utf8")).toContain("# cs/about");
    write("cs.html", "<html><head><title>x</title></head><body><div>Loading</div></body></html>");
    expect(() => writeMarkdown(dir)).toThrow(/\/cs: no title or no <h1>/);
    rmSync(dir, { recursive: true });
  });
});
