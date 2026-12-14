#!/usr/bin/env node
/**
 * Captures real app screens for the landing page (public/images/app/*.webp):
 * the actual planner and Free Together, filled with the built-in fictional demo
 * data, at phone size, in light and dark (`-dark`). Re-run after a visible app change so the landing never
 * shows an outdated UI:
 *   npm run build:release && node scripts/landing-screens.mjs
 * Fictional content only (demo people, made-up week).
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { startServer } from "./serve-static.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const OUT = "public/images/app";
mkdirSync(OUT, { recursive: true });
const PORT = 3123;
const B = `http://localhost:${PORT}`;
const { server } = await startServer("out", PORT);
const browser = await chromium.launch();
const VIEW = { width: 390, height: 844 };

async function phone(colorScheme) {
  const ctx = await browser.newContext({
    viewport: VIEW, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme, reducedMotion: "reduce", locale: "en-GB", timezoneId: "Europe/Prague",
  });
  // First-run tour and What's new already seen, like a returning user.
  await ctx.addInitScript(() => {
    try { localStorage.setItem("wcw-guide", JSON.stringify({ tourDone: true, seen: "9999.0.0" })); } catch {}
  });
  return ctx.newPage();
}

async function save(p, name, suffix) {
  await p.waitForTimeout(600);
  const png = await p.screenshot();
  await sharp(png).webp({ quality: 78 }).toFile(`${OUT}/${name}${suffix}.webp`);
  console.log("✓", name + suffix);
}

// Light and dark, so the landing shows the screens in the visitor's theme.
for (const [scheme, suffix] of [["light", ""], ["dark", "-dark"]]) {
  // ---------- planner with demo data ----------
  const p = await phone(scheme);
  await p.goto(B + "/app", { waitUntil: "networkidle" });
  await p.getByLabel("What should we call you?").fill("Emma");
  await p.getByRole("button", { name: /demo data/i }).click();
  await p.getByRole("heading", { level: 1, name: /Emma/ }).waitFor();
  await save(p, "today", suffix);

  const spaceId = (name) => p.evaluate((n) => JSON.parse(localStorage.getItem("wcw-data-v1")).spaces.find((s) => s.name === n).id, name);
  const home = await spaceId("Home");
  const crew = await spaceId("Thursday crew");

  await p.goto(`${B}/app/find-time?space=${home}`, { waitUntil: "networkidle" });
  await p.getByRole("heading", { level: 1, name: "Find time" }).waitFor();
  await save(p, "find-time", suffix);

  for (const [id, tab, name] of [[crew, "polls", "poll"], [crew, "money", "split"], [home, "shopping", "home"]]) {
    await p.goto(`${B}/app/space?id=${id}&tab=${tab}`, { waitUntil: "networkidle" });
    await p.getByRole("tabpanel").waitFor();
    await save(p, name, suffix);
  }

  // ---------- Free Together: Alex sends, Sam answers ----------
  const a = await phone(scheme);
  await a.goto(B + "/t", { waitUntil: "networkidle" });
  await a.getByLabel("Your name").fill("Alex");
  await a.getByRole("button", { name: "Evening every day" }).click();
  await a.locator("button.ft-cell").nth(5 * 4).click();
  await save(a, "together-pick", suffix);
  await a.getByRole("button", { name: /get my link/i }).click();
  await a.getByRole("heading", { name: /now send it to your person/i }).waitFor();
  const link = await a.getByRole("textbox", { name: "Link" }).inputValue();

  const g = await phone(scheme);
  await g.goto(link.replace(/^https?:\/\/[^/]+/, B), { waitUntil: "networkidle" });
  await g.getByLabel("Your name").fill("Sam");
  const cells = g.locator("button.ft-cell");
  for (const i of [1 * 4 + 2, 3 * 4 + 2, 3 * 4 + 3, 5 * 4 + 0]) await cells.nth(i).click();
  await g.getByRole("button", { name: /show our overlap/i }).click();
  await g.getByRole("heading", { level: 1, name: /together this week/ }).waitFor();
  await save(g, "together-result", suffix);

}

await browser.close();
server.close();
