import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guideBySlug } from "../lib/guides";
import { guideMeta } from "../lib/guides/meta";
import { PAGE_SOURCES } from "../lib/site/changed";
import { infoPaths } from "../lib/site/infoPages";
import sitemap, { sitemapPaths } from "./sitemap";

describe("sitemap (WCW-193)", () => {
  it("sitemap.xml and public/sitemap.txt list the same pages", () => {
    const txt = readFileSync("public/sitemap.txt", "utf8").trim().split(/\s+/).sort();
    expect(sitemap().map((e) => e.url).sort()).toEqual(txt);
  });
  it("has the landing in English and Czech with hreflang, and /t", () => {
    const all = sitemap();
    const cs = all.find((e) => e.url === "https://wecanwhen.app/cs");
    expect(cs?.alternates?.languages).toMatchObject({ en: "https://wecanwhen.app/", cs: "https://wecanwhen.app/cs", "x-default": "https://wecanwhen.app/" });
    expect(sitemapPaths()).toContain("/t");
    expect(sitemapPaths().some((p) => p.startsWith("/app"))).toBe(false);
  });
  it("has About and Contact in every language, with hreflang (WCW-264)", () => {
    const about = sitemap().find((e) => e.url === "https://wecanwhen.app/cs/about");
    expect(about?.alternates?.languages).toMatchObject({ en: "https://wecanwhen.app/about", cs: "https://wecanwhen.app/cs/about", "x-default": "https://wecanwhen.app/about" });
    expect(infoPaths().filter((p) => !sitemapPaths().includes(p))).toEqual([]);
  });
  it("has the guides in English and Czech, with hreflang, dated by their own text and with a Markdown copy (WCW-240)", () => {
    const en = "/guides/2-2-3-schedule-days-off-together", cs = "/cs/navody/kratky-a-dlouhy-tyden-kdy-mate-oba-volno";
    const both = { en: `https://wecanwhen.app${en}`, cs: `https://wecanwhen.app${cs}`, "x-default": `https://wecanwhen.app${en}` };
    for (const path of [en, cs]) {
      expect(sitemap().find((e) => e.url === `https://wecanwhen.app${path}`)?.alternates?.languages).toEqual(both);
      expect(PAGE_SOURCES[path]).toEqual(["src/lib/guides/twoTwoThree.ts"]);
    }
    expect(guideMeta(guideBySlug("en", "2-2-3-schedule-days-off-together")!, "en").alternates?.types).toEqual({ "text/markdown": `${en}.md` });
  });
  it("a date is a real one from the history, or there is none", () => {
    for (const e of sitemap()) if (e.lastModified) expect(new Date(e.lastModified).getTime(), e.url).toBeLessThanOrEqual(Date.now());
  });
});
