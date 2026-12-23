#!/usr/bin/env node
/**
 * Photos of the app beside the sign-up card (src/lib/appScreens.ts): Today and Find time, from the
 * real app with its fictional demo data, light and dark, in all five languages.
 *   npm run build:release && node scripts/app-screens.mjs
 * Writes public/images/app/[lang/]{today,find-time}[-dark].webp. LANGS=en,cs limits the languages.
 * Take them again whenever Today or Find time look different, or people sign up next to an app
 * that is gone. The website itself has none: it draws the app's cards (AppCards.tsx, WCW-D135).
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { startServer } from "./serve-static.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const LOCALES = { en: "en-GB", cs: "cs-CZ", pl: "pl-PL", uk: "uk-UA", bg: "bg-BG" };
const langs = (process.env.LANGS ?? Object.keys(LOCALES).join()).split(",").filter((l) => LOCALES[l]);
const VIEW = { width: 390, height: 844 };
/** A morning, so the greeting is the short one and fits a line in every language. */
const MORNING = new Date(`${new Date().toISOString().slice(0, 10)}T07:10:00Z`);
const { server, url: B } = await startServer("out");
const browser = await chromium.launch();

for (const lang of langs) {
  const dict = lang === "en" ? {} : JSON.parse(readFileSync(`src/lib/i18n/messages/${lang}.json`, "utf8"));
  const t = (k) => (typeof dict[k] === "string" ? dict[k] : k);
  const OUT = lang === "en" ? "public/images/app" : `public/images/app/${lang}`;
  mkdirSync(OUT, { recursive: true });
  for (const [scheme, suffix] of [["light", ""], ["dark", "-dark"]]) {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, reducedMotion: "reduce", locale: LOCALES[lang], timezoneId: "Europe/Prague" });
    // First-run tour, What's new and tips already seen, like someone coming back.
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem("wcw-guide", JSON.stringify({ tourDone: true, seen: "9999.0.0" }));
        localStorage.setItem("wcw-tips", JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true }));
      } catch {}
    });
    const p = await ctx.newPage();
    await p.clock.install({ time: MORNING });
    await p.clock.resume();
    const save = async (name) => {
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.waitForTimeout(700);
      await sharp(await p.screenshot()).webp({ quality: 78 }).toFile(`${OUT}/${name}${suffix}.webp`);
      console.log("✓", lang, name + suffix);
    };
    await p.goto(B + "/app", { waitUntil: "networkidle" });
    await p.getByLabel(t("What should we call you?")).fill("Emma");
    await p.getByRole("button", { name: t("Just exploring? Try it with demo data") }).click();
    await p.getByRole("heading", { level: 1, name: /Emma/ }).waitFor();
    // No dates: not over the greeting, not in the card. They would look stale a day later.
    await p.evaluate(() => {
      const day = document.querySelector("h1")?.previousElementSibling;
      if (day instanceof HTMLElement) day.style.display = "none";
      const card = document.querySelector('[data-testid="countdown"]');
      const texts = card ? document.createTreeWalker(card, NodeFilter.SHOW_TEXT) : null;
      for (let n = texts?.nextNode(); n; n = texts.nextNode()) if (/ · \d/.test(n.data)) n.data = n.data.replace(/^.* · /, "");
    });
    await save("today");
    const home = await p.evaluate(() => JSON.parse(localStorage.getItem("wcw-data-v1")).spaces.find((s) => s.kind === "household").id);
    await p.goto(`${B}/app/find-time?space=${home}`, { waitUntil: "networkidle" });
    await p.getByRole("heading", { level: 1 }).waitFor();
    await save("find-time");
    await ctx.close();
  }
}

await browser.close();
server.close();
