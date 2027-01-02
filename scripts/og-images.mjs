#!/usr/bin/env node
/**
 * Renders the 1200x630 link-preview pictures (Open Graph / X cards) into
 * public/og/, one per website language (landing-cs.png…). They are what WhatsApp, iMessage, Messenger, Slack and X show
 * when someone pastes wecanwhen.app, a Free Together link or an invite to a space
 * (WCW-257), so they carry the offer in words, not just the logo. The invite's says
 * nothing about who or which space: a picture's address is no place for names.
 *
 * Uses the built site for the brand fonts: run `npm run build:release`, then
 *   node scripts/og-images.mjs            (all of them)
 *   node scripts/og-images.mjs invite     (one kind: landing, together, invite or guides)
 * and commit the pictures. Fictional content only. A guide's card is its title and the week it
 * draws, taken from the built page, so the two never differ (WCW-240).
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
  /* Figtree has no Cyrillic. */
  :root:lang(uk) :is(body, p, h1, .chip), :root:lang(bg) :is(body, p, h1, .chip) { font-family: var(--font-inter), system-ui, sans-serif; }
  .grid { position: absolute; right: 80px; top: 200px; display: grid; grid-template-columns: repeat(7, 44px); gap: 10px; }
  .grid i { display: block; width: 44px; height: 44px; border-radius: 12px; background: #EFE6F7; }
  /* Two columns a weekend, with the week between them left out (WCW-263). */
  .grid.pairs { grid-template-columns: 40px 40px repeat(3, 8px 40px 40px); gap: 10px 5px; } .grid.pairs i { width: 40px; height: 52px; }
  /* Answered: only the time everybody has is lit, in the shared time's lime. */
  .grid i.on { display: grid; place-items: center; background: #E6F29A; box-shadow: 0 0 0 3px #2E1649 inset; } .grid i.on svg { width: 26px; height: 26px; }
  .grid i.off { background: #F1E8FC; }
  /* A poll: its answers without their words, one of them tapped. */
  .ballot { position: absolute; right: 80px; top: 196px; width: 368px; display: flex; flex-direction: column; gap: 16px; }
  .ballot i { position: relative; display: flex; align-items: center; justify-content: flex-end; height: 76px; box-sizing: border-box; padding: 0 20px; border-radius: 24px; background: #F1E8FC; overflow: hidden; }
  .ballot i::before { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--w); background: #DCC7F7; }
  .ballot i.on { box-shadow: 0 0 0 4px #2E1649 inset; } .ballot i.on::before { background: linear-gradient(90deg, #A98BF7, #FFB38C); }
  .ballot svg { position: relative; width: 40px; height: 40px; }
  .grid i.a { background: #C9A7F2; } .grid i.b { background: #FFB38C; } .grid i.both { background: linear-gradient(135deg, #A98BF7, #FFB38C); box-shadow: 0 0 0 3px #2E1649 inset; }
  /* The invitation on its way out of the envelope: the app's paper card (invite-card.css), large. */
  .env { background: #E9DDFB; }
  .env .glow { background: radial-gradient(620px 460px at 88% 0%, #FFDCCB 0%, transparent 70%), radial-gradient(560px 420px at 4% 8%, #D9C4F8 0%, transparent 72%); }
  .env .back { position: absolute; left: 110px; right: 110px; top: 326px; height: 420px; border-radius: 26px; background: #8F68CF; }
  .env .paper { position: absolute; left: 170px; right: 170px; top: 46px; height: 640px; box-sizing: border-box; padding: 46px 50px; border-radius: 22px; background: #FFFDF9; background-image: radial-gradient(rgba(46, 22, 73, .05) 1px, transparent 1.4px); background-size: 9px 9px; box-shadow: 0 18px 44px rgba(46, 22, 73, .22); transform: rotate(-1.6deg); }
  .env .brand { font-size: 30px; gap: 12px; } .env .brand svg { width: 46px; height: 39px; }
  .env h1 { margin-top: 30px; max-width: 590px; font-size: 88px; line-height: 1; }
  .env .line { position: relative; display: inline-block; margin-top: 34px; padding: 6px 14px 8px; font-family: var(--font-inter), system-ui, sans-serif; font-weight: 600; font-size: 31px; line-height: 1.3; }
  .env .line svg { position: absolute; inset: 0 -6px; width: calc(100% + 12px); height: 100%; } .env .line b { position: relative; font-weight: inherit; }
  :root:lang(uk) .env h1, :root:lang(bg) .env h1 { font-size: 78px; } :root:lang(bg) .env .line { max-width: 540px; }
  .env .front { position: absolute; left: 110px; right: 110px; top: 418px; height: 330px; }
  .env .front svg { display: block; width: 980px; height: 330px; filter: drop-shadow(0 -6px 14px rgba(46, 22, 73, .16)); }
  .env .stamp { position: absolute; right: 48px; top: 44px; transform: rotate(4deg); filter: drop-shadow(0 2px 4px rgba(46, 22, 73, .25)); }
  .env .stamp span { --r: 7px; display: block; padding: 14px; background: #FFFFFF; mask: radial-gradient(var(--r), #0000 98%, #000) round calc(var(--r) * -1.5) calc(var(--r) * -1.5) / calc(var(--r) * 3) calc(var(--r) * 3), linear-gradient(#000 0 0) content-box; }
  .env .stamp i { display: grid; place-items: center; width: 150px; height: 168px; background: #F1E8FC; } .env .stamp svg { width: 108px; height: 90px; }
`;

// 7 days x 4 blocks: a = only you, b = only them, both = overlap (fictional week).
const week = [
  "a.both..", ".a.b.", "b..a.", "..both.both", "a.b..", ".both.a", "b.a.both",
].map((d) => d.split(".").concat(["", "", "", ""]).slice(0, 4));
const grid = `<div class="grid" aria-hidden="true">${[0, 1, 2, 3].map((r) => week.map((d) => `<i class="${d[r]}"></i>`).join("")).join("")}</div>`;

const tick = `<svg viewBox="0 0 24 24" fill="none" stroke="#2E1649" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
/** Four weekends, Saturday and Sunday side by side: morning, afternoon, evening. */
const weekends = [["a", "", "b", "", "", "a", "", "b"], ["", "both", "a", "", "both", "", "b", ""], ["b", "", "both", "a", "", "b", "both", "a"]];
const weekendGrid = `<div class="grid pairs" aria-hidden="true">${weekends.map((r) => r.map((c, i) => `${i && i % 2 === 0 ? "<b></b>" : ""}<i class="${c}"></i>`).join("")).join("")}</div>`;
/** The same week as `grid`, answered. */
const answered = `<div class="grid" aria-hidden="true">${[0, 1, 2, 3].map((r) => week.map((d) => (d[r] === "both" ? `<i class="on">${tick}</i>` : `<i class="off"></i>`)).join("")).join("")}</div>`;
const ballot = `<div class="ballot" aria-hidden="true"><i style="--w:38%"></i><i class="on" style="--w:76%">${tick}</i><i style="--w:22%"></i></div>`;

const LANGS = ["en", "cs", "pl", "uk", "bg"];
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
/** The card's words in one language: the site's and the app's own translations, so they never drift. */
const words = (lang) => {
  if (lang === "en") return (k) => k;
  const dict = { ...read(`src/lib/i18n/messages/${lang}.json`), ...read(`src/lib/site/messages/${lang}.json`) };
  return (k) => { if (typeof dict[k] !== "string") throw new Error(`${lang}: no translation for "${k}"`); return dict[k]; };
};

/** A question on the left, what it is about on the right. */
const ask = (title, sub, art, lang, name = "Free Together") => `<div class="og"><div class="glow"></div>
    <div class="brand">${mark}${name}</div>
    ${art}
    <div style="position:relative;display:flex;flex-direction:column;gap:22px">
      <h1 style="max-width:600px;font-size:${lang === "bg" ? 62 : 76}px">${title}</h1>
      <p style="max-width:${lang === "en" ? 660 : 600}px">${sub}</p>
    </div>
  </div>`;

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
  // One per kind of link (WCW-263): the picture is what people read first in a chat, and it said "this week" over everything.
  together: ask(t("When are we both free this week?"), lang === "en" ? "Tap yours. 10 seconds, no account, no app." : `${t("Answer in 10 seconds")}. ${t("No account, no app")}.`, grid, lang),
  "together-days": ask(t("When are we both free?"), lang === "en" ? "Tap yours. 10 seconds, no account, no app." : `${t("Answer in 10 seconds")}. ${t("No account, no app")}.`, grid, lang),
  "together-weekends": ask(t("Which weekend works for us?"), lang === "en" ? "Tap yours. 10 seconds, no account, no app." : `${t("Answer in 10 seconds")}. ${t("No account, no app")}.`, weekendGrid, lang),
  "together-result": ask(t("The answers are in"), t("See when it works. Not in yet? Add your times."), answered, lang),
  vote: ask(t("You’re invited to vote"), t("Tap your answer and type your name. No app, no sign-up."), ballot, lang, "WeCanWhen"),
  invite: `<div class="og env"><div class="glow"></div>
    <div class="back"></div>
    <div class="paper">
      <div class="brand">WeCanWhen</div>
      <h1>${t("You’re invited")}</h1>
      <div class="line"><svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3.4 L22 2.2 L51 3 L78 1.8 L100 2.8 L99 18 L74 19 L48 17.8 L24 19 L1 18.2 Z" fill="#E6F29A"/></svg><b>${t("Find time. Make plans. Do life together.")}</b></div>
      <div class="stamp"><span><i>${mark}</i></span></div>
    </div>
    <div class="front"><svg viewBox="0 0 980 330" aria-hidden="true">
      <path d="M0 26 Q0 0 24 14 L462 190 Q490 201 518 190 L956 14 Q980 0 980 26 V330 H0 Z" fill="#A98BF7"/>
      <path d="M0 330 L430 158 Q490 134 550 158 L980 330 Z" fill="#B79DF9"/>
    </svg></div>
  </div>`,
});
const only = process.argv.slice(2);
const cards = LANGS.flatMap((lang) => Object.entries(cardsIn(lang)).filter(([name]) => !only.length || only.includes(name)).map(([name, html]) => [`${name}${lang === "en" ? "" : `-${lang}`}`, html, lang]));

mkdirSync("public/og", { recursive: true });
const { server, url } = await startServer("out");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [name, html, lang] of cards) {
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
for (const list of only.length && !only.includes("guides") ? [] : ["/guides", "/cs/navody"]) {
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
