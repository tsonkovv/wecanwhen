#!/usr/bin/env node
/**
 * Renders the 1200x630 link-preview pictures (Open Graph / X cards) into
 * public/og/, one per website language (landing-cs.png…). They are what WhatsApp, iMessage, Messenger, Slack and X show
 * when someone pastes wecanwhen.app or a Free Together link, so they carry
 * the offer in words, not just the logo.
 *
 * Uses the built site for the brand fonts: run `npm run build:release`, then
 *   node scripts/og-images.mjs           (everything)
 *   node scripts/og-images.mjs guides    (only the guides' pictures, WCW-240)
 * and commit the pictures. Fictional content only. A guide's card is its title and the week it
 * draws, taken from the built page, so the two never differ.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { startServer } from "./serve-static.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const mark = readFileSync("public/brand/mark.svg", "utf8").replace(/<\?xml[^>]*>/, "");

const css = `
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { background: #FFF7F3; color: #2E1649; font-family: var(--font-display-face), system-ui, sans-serif; }
  .og { position: relative; box-sizing: border-box; width: 1200px; height: 630px; padding: 72px 80px; display: flex; flex-direction: column; justify-content: space-between; }
  .glow { position: absolute; inset: 0; background: radial-gradient(600px 420px at 100% 0%, #F1E8FC 0%, transparent 70%), radial-gradient(520px 380px at 0% 100%, #FFE6DC 0%, transparent 70%); }
  .brand { position: relative; display: flex; align-items: center; gap: 16px; font-weight: 800; font-size: 38px; letter-spacing: -0.01em; }
  .brand svg { width: 64px; height: 54px; }
  h1 { position: relative; margin: 0; font-size: 84px; line-height: 1.02; font-weight: 800; letter-spacing: -0.03em; max-width: 900px; }
  p { position: relative; margin: 0; font-family: var(--font-inter), system-ui, sans-serif; font-size: 32px; line-height: 1.3; color: #5B4A70; max-width: 860px; }
  .chips { position: relative; display: flex; gap: 14px; flex-wrap: wrap; }
  .chip { font-family: var(--font-inter), system-ui, sans-serif; font-weight: 600; font-size: 26px; padding: 12px 22px; border-radius: 999px; }
  .lilac { background: #F1E8FC; } .lime { background: #F2F8C9; } .coral { background: #FFE6DC; } .sky { background: #E1F3FC; }
  .night { background: linear-gradient(160deg, #4A2C78 0%, #2E1649 75%); color: #fff; }
  .night .glow { background: radial-gradient(700px 420px at 20% 0%, rgba(155, 110, 230, .45) 0%, transparent 70%); }
  .night p { color: #D7CDE6; }
  .night h1 { color: #fff; font-size: 92px; }
  .night .chip { font-size: 24px; padding: 10px 20px; }
  .night .chip { color: #2E1649; }
  /* Figtree and the first Inter files have no Cyrillic. */
  :root:lang(uk) :is(body, p, h1, .chip), :root:lang(bg) :is(body, p, h1, .chip) { font-family: var(--font-inter-cyrillic), system-ui, sans-serif; }
  .grid { position: absolute; right: 80px; top: 200px; display: grid; grid-template-columns: repeat(7, 44px); gap: 10px; }
  .grid i { display: block; width: 44px; height: 44px; border-radius: 12px; background: #EFE6F7; }
  .grid i.a { background: #C9A7F2; } .grid i.b { background: #FFB38C; } .grid i.both { background: linear-gradient(135deg, #A98BF7, #FFB38C); box-shadow: 0 0 0 3px #2E1649 inset; }
`;

// 7 days x 4 blocks: a = only you, b = only them, both = overlap (fictional week).
const week = [
  "a.both..", ".a.b.", "b..a.", "..both.both", "a.b..", ".both.a", "b.a.both",
].map((d) => d.split(".").concat(["", "", "", ""]).slice(0, 4));
const grid = `<div class="grid" aria-hidden="true">${[0, 1, 2, 3].map((r) => week.map((d) => `<i class="${d[r]}"></i>`).join("")).join("")}</div>`;

const LANGS = ["en", "cs", "pl", "uk", "bg"];
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
/** The card's words in one language: the site's and the app's own translations, so they never drift. */
const words = (lang) => {
  if (lang === "en") return (k) => k;
  const dict = { ...read(`src/lib/i18n/messages/${lang}.json`), ...read(`src/lib/site/messages/${lang}.json`) };
  return (k) => { if (typeof dict[k] !== "string") throw new Error(`${lang}: no translation for "${k}"`); return dict[k]; };
};

const cardsIn = (lang, t = words(lang)) => ({
  // Site brief 2026-12-19: the hero's words, on the hero's night panel.
  landing: `<div class="og night"><div class="glow"></div>
    <div class="brand">${mark}WeCanWhen</div>
    <div style="position:relative;display:flex;flex-direction:column;gap:22px">
      <h1 style="font-size:${lang === "bg" ? 72 : 78}px;max-width:1040px">${t("You live together. You pass in the doorway.").replace(". ", ".<br>")}</h1>
      <p>${lang === "en" ? "See when you’re both free, night shifts included. One link, no app, no account." : t("Find when you’re both free, night shifts included. One link, no app, no account. Free to start.")}</p>
    </div>
    ${lang === "en" ? "" : `<div class="chips"><span class="chip lime">${t("Find time")}</span><span class="chip lilac">${t("Polls")}</span><span class="chip coral">${t("Groceries")}</span></div>`}${lang !== "en" ? "" : `<div class="chips"><span class="chip lime">Find time</span><span class="chip lilac">Plans &amp; polls</span><span class="chip coral">Groceries &amp; chores</span><span class="chip sky">EU-hosted · no ads</span></div>`}
  </div>`,
  together: `<div class="og"><div class="glow"></div>
    <div class="brand">${mark}Free Together</div>
    ${grid}
    <div style="position:relative;display:flex;flex-direction:column;gap:22px">
      <h1 style="max-width:600px;font-size:${lang === "bg" ? 62 : 76}px">${t("When are we both free this week?")}</h1>
      <p style="max-width:${lang === "en" ? 660 : 600}px">${lang === "en" ? "Tap yours. 10 seconds, no account, no app." : `${t("Answer in 10 seconds")}. ${t("No account, no app")}.`}</p>
    </div>
  </div>`,
});
const cards = LANGS.flatMap((lang) => Object.entries(cardsIn(lang)).map(([name, html]) => [`${name}${lang === "en" ? "" : `-${lang}`}`, html, lang]));

mkdirSync("public/og", { recursive: true });
const { server, url } = await startServer("out");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [name, html, lang] of process.argv[2] === "guides" ? [] : cards) {
  await page.goto(url + "/", { waitUntil: "networkidle" });
  await page.evaluate(({ html, css, lang }) => {
    document.documentElement.lang = lang;
    document.body.className = document.body.className; // keep next/font variables on <html>/<body>
    document.body.innerHTML = html;
    const s = document.createElement("style");
    s.textContent = css;
    document.head.append(s);
    document.documentElement.removeAttribute("data-theme");
  }, { html, css, lang });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `public/og/${name}.png`, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(`✓ public/og/${name}.png`);
}

const guideCss = `
  .og.guide { padding: 60px 56px 60px 64px; display: grid; grid-template: auto 1fr / 470px 1fr; gap: 0 52px; }
  .guide h1 { max-width: none; align-self: center; font-size: 54px; line-height: 1.06; text-wrap: balance; }
  .guide .weeks { position: relative; margin: 0; grid-column: 2; grid-row: 1 / 3; align-self: center; display: grid; gap: 26px; padding: 26px 26px 24px 18px; border-radius: 40px; background: #ffffffa8; box-shadow: 0 18px 44px -26px #2E164959; }
  .guide .gd-week-name { margin: 0 0 8px 26px; font: 700 21px var(--font-display-face); color: #2E1649; }
  .guide .gd-lanes { height: 390px; } .guide .is-two .gd-lanes { height: 168px; }
`;
// How a guide's page is found: the two lists of guides link to all of them.
for (const [list, lang] of [["/guides", "en"], ["/cs/navody", "cs"]]) {
  await page.goto(url + list, { waitUntil: "load" });
  const paths = await page.locator(".lp-sheet section h2 a").evaluateAll((l) => l.map((a) => new URL(a.href).pathname));
  for (const path of paths) {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(url + path, { waitUntil: "networkidle" });
    const file = await page.evaluate(({ css, mark }) => {
      const h1 = document.querySelector("h1").textContent;
      const weeks = [...document.querySelectorAll(".gd-week")].map((w) => { w.querySelector(".sr-only").remove(); return w.outerHTML; });
      const name = new URL(document.querySelector('meta[property="og:image"]').content).pathname;
      document.body.innerHTML = `<div class="site" style="min-height:0"><div class="og guide"><div class="glow"></div><div class="brand">${mark}WeCanWhen</div><h1>${h1}</h1><div class="gd-pic weeks ${weeks.length > 1 ? "is-two" : ""}">${weeks.join("")}</div></div></div>`;
      const s = document.createElement("style"); s.textContent = css; document.head.append(s);
      return name;
    }, { css: css + guideCss, mark });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `public${file}`, type: "jpeg", quality: 88, clip: { x: 0, y: 0, width: 1200, height: 630 } });
    console.log(`✓ public${file}`);
  }
}
await browser.close();
server.close();
