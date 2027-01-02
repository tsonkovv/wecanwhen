#!/usr/bin/env node
/**
 * The pictures the scenes use beyond Today and Find time (those come from public/images/app through prep.sh):
 * a free-time link (/t) with its result and card, a poll, a split cost, chores and the shopping list.
 * Taken like scripts/app-screens.mjs does: from a local build in out/, with made-up demo data, in English and
 * Czech, light and dark, 780x1688. Writes only into ./assets (ignored by git), never into public/.
 *   npm run build:release && docs/drafts/marketing/video-render/prep.sh && node docs/drafts/marketing/video-render/screens.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { startServer } from "../../../../scripts/serve-static.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const here = fileURLToPath(new URL(".", import.meta.url));
const root = `${here}../../../../`;
const LOCALES = { en: "en-GB", cs: "cs-CZ" };
const day = new Date();
if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
const MORNING = new Date(`${day.toISOString().slice(0, 10)}T07:10:00Z`);
const { server, url: B } = await startServer(`${root}out`);
const browser = await chromium.launch();

for (const [lang, locale] of Object.entries(LOCALES)) {
  const dict = lang === "en" ? {} : JSON.parse(readFileSync(`${root}src/lib/i18n/messages/${lang}.json`, "utf8"));
  const t = (k) => (typeof dict[k] === "string" ? dict[k] : k);
  const OUT = lang === "en" ? `${here}assets` : `${here}assets/${lang}`;
  mkdirSync(OUT, { recursive: true });
  for (const [scheme, suffix] of [["light", ""], ["dark", "-dark"]]) {
    const phone = async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, reducedMotion: "reduce", locale, timezoneId: "Europe/Prague", serviceWorkers: "block" });
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem("wcw-guide", JSON.stringify({ tourDone: true, seen: "9999.0.0" }));
          localStorage.setItem("wcw-tips", JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true }));
          localStorage.setItem("wcw-install", JSON.stringify({ notNow: 2 }));
        } catch {}
        // The card is handed to the share sheet: keep it instead.
        navigator.canShare = () => true;
        navigator.share = async (d) => {
          const r = new FileReader();
          r.onload = () => (window.__card = r.result);
          r.readAsDataURL(d.files[0]);
        };
      });
      // Nothing leaves this machine: no counters, no accounts.
      await ctx.route((url) => url.origin !== B, (route) => route.abort());
      const p = await ctx.newPage();
      p.setDefaultTimeout(15000);
      await p.clock.install({ time: MORNING });
      await p.clock.resume();
      return { ctx, p };
    };
    /** `top`: what to scroll to the top of the picture; without it the page's own top. */
    const save = async (p, name, top) => {
      await p.evaluate(() => window.scrollTo(0, 0));
      if (top) await top.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top - 12));
      await p.waitForTimeout(900);
      await sharp(await p.screenshot()).webp({ quality: 78 }).toFile(`${OUT}/${name}${suffix}.webp`);
      console.log("✓", lang, name + suffix);
    };

    // The free-time link: Alex marks the week, Sam answers on another phone.
    const A = await phone();
    await A.p.goto(`${B}${lang === "en" ? "" : `/${lang}`}/t`, { waitUntil: "networkidle" });
    await A.p.locator("form.ft-form").waitFor();
    // Every evening and Saturday morning: cells are days of four parts.
    for (const i of [0, 1, 2, 3, 4, 5, 6].map((d) => d * 4 + 2).concat(5 * 4)) await A.p.locator("button.ft-cell").nth(i).click();
    await A.p.getByLabel(t("Your name")).fill("Alex");
    await save(A.p, "together-pick");
    await A.p.getByRole("button", { name: t("Get my link") }).click();
    const box = A.p.getByRole("textbox", { name: t("Link") });
    await box.waitFor();
    const link = await box.inputValue();
    await box.evaluate((el, local) => (el.value = el.value.replace(local, "https://wecanwhen.app")), B);
    await save(A.p, "together-link");
    await A.ctx.close();

    const G = await phone();
    await G.p.goto(link, { waitUntil: "networkidle" });
    await G.p.getByRole("button", { name: t("Pick exact days instead") }).click();
    for (const i of [1 * 4 + 2, 3 * 4 + 2, 5 * 4]) await G.p.locator("button.ft-cell").nth(i).click();
    await G.p.getByLabel(t("Your name")).fill("Sam");
    await G.p.getByRole("button", { name: t("Show our overlap") }).click();
    await G.p.getByTestId("best-bet").waitFor();
    await G.p.getByRole("textbox", { name: t("Link") }).evaluate((el, local) => (el.value = el.value.replace(local, "https://wecanwhen.app")), B);
    await save(G.p, "together-result");
    await G.p.getByRole("button", { name: t("Save for story") }).click();
    await G.p.waitForFunction(() => window.__card);
    const card = Buffer.from((await G.p.evaluate(() => window.__card)).split(",")[1], "base64");
    // One card, as the scenes have always used it: the light one.
    if (!suffix) await sharp(card).resize(540).webp({ quality: 85 }).toFile(`${OUT}/together-card.webp`);
    await G.ctx.close();

    // The app with its demo data.
    const { ctx, p } = await phone();
    await p.goto(`${B}/app`, { waitUntil: "networkidle" });
    await p.getByLabel(t("What should we call you?")).fill("Emma");
    await p.getByRole("button", { name: t("Just exploring? Try it with demo data") }).click();
    await p.getByRole("heading", { level: 1, name: /Emma/ }).waitFor();
    const data = await p.evaluate(() => JSON.parse(localStorage.getItem("wcw-data-v1")));
    const home = data.spaces.find((s) => s.kind === "household").id;
    const crew = data.polls[0].spaceId;
    for (const [name, space, tab] of [["chores", home, "tasks"], ["home", home, "shopping"], ["poll", crew, "polls"], ["split", crew, "money"]]) {
      await p.goto(`${B}/app/space?id=${space}&tab=${tab}`, { waitUntil: "networkidle" });
      const tabs = p.locator(".astryx-tab[data-selected]").first();
      await tabs.waitFor();
      await save(p, name, tabs);
    }
    await ctx.close();
  }
}

await browser.close();
server.close();
