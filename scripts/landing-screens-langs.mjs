#!/usr/bin/env node
/**
 * The real app screens the Czech, Polish, Ukrainian and Bulgarian pages show, captured in that
 * language (fix batch 2026-12-20, item 2: /cs showed English screens in the hero and on the
 * sign-up card). Same fictional demo data as scripts/landing-screens.mjs, light and dark:
 *   npm run build:release && node scripts/landing-screens-langs.mjs
 * Writes public/images/app/{lang}/{name}[-dark].webp for the names in LOCALIZED_SCREENS
 * (src/components/landing/AppScreen.tsx). LANGS=cs,pl limits the languages.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { startServer } from "./serve-static.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const LOCALES = { cs: "cs-CZ", pl: "pl-PL", uk: "uk-UA", bg: "bg-BG" };
const langs = (process.env.LANGS ?? "cs,pl,uk,bg").split(",").filter((l) => LOCALES[l]);
const VIEW = { width: 390, height: 844 };
const { server, url: B } = await startServer("out");
const browser = await chromium.launch();

for (const lang of langs) {
  const dict = JSON.parse(readFileSync(`src/lib/i18n/messages/${lang}.json`, "utf8"));
  const t = (k) => (typeof dict[k] === "string" ? dict[k] : k);
  const OUT = `public/images/app/${lang}`;
  mkdirSync(OUT, { recursive: true });
  for (const [scheme, suffix] of [["light", ""], ["dark", "-dark"]]) {
    const ctx = await browser.newContext({
      viewport: VIEW, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      colorScheme: scheme, reducedMotion: "reduce", locale: LOCALES[lang], timezoneId: "Europe/Prague",
    });
    await ctx.addInitScript(() => {
      try { localStorage.setItem("wcw-guide", JSON.stringify({ tourDone: true, seen: "9999.0.0" })); } catch {}
      try { localStorage.setItem("wcw-tips", JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true })); } catch {}
    });
    const p = await ctx.newPage();
    const shot = async (name, clipTop) => {
      await p.waitForTimeout(700);
      const png = clipTop === undefined ? await p.screenshot() : await p.screenshot({ clip: { x: 0, y: clipTop, width: VIEW.width, height: VIEW.height } });
      await sharp(png).webp({ quality: 78 }).toFile(`${OUT}/${name}${suffix}.webp`);
      console.log("✓", lang, name + suffix);
    };

    await p.goto(B + "/app", { waitUntil: "networkidle" });
    await p.getByLabel(t("What should we call you?")).fill("Emma");
    await p.getByRole("button", { name: t("Just exploring? Try it with demo data") }).click();
    await p.getByRole("heading", { level: 1, name: /Emma/ }).waitFor();
    // As in landing-screens.mjs: no capture date above the greeting.
    await p.evaluate(() => { const e = document.querySelector("h1")?.previousElementSibling; if (e instanceof HTMLElement) e.style.display = "none"; });
    await shot("today");

    const ids = await p.evaluate(() => {
      const d = JSON.parse(localStorage.getItem("wcw-data-v1"));
      return { home: d.spaces.find((s) => s.kind === "household").id, crew: d.spaces.find((s) => s.kind === "friends").id };
    });
    await p.goto(`${B}/app/find-time?space=${ids.home}`, { waitUntil: "networkidle" });
    await p.getByRole("heading", { level: 1, name: t("Find time") }).waitFor();
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot("find-time");

    for (const [id, tab, name] of [[ids.crew, "polls", "poll"], [ids.home, "shopping", "home"]]) {
      await p.goto(`${B}/app/space?id=${id}&tab=${tab}`, { waitUntil: "networkidle" });
      await p.getByRole("tabpanel").waitFor();
      await p.setViewportSize({ width: VIEW.width, height: 1400 });
      const top = await p.getByRole("tabpanel").evaluate((el) => Math.max(0, el.getBoundingClientRect().top - 92));
      await shot(name, top);
      await p.setViewportSize(VIEW);
    }
    await ctx.close();
  }
}
await browser.close();
server.close();
