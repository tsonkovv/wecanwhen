#!/usr/bin/env node
/**
 * Captures real app screens for the landing page (public/images/app/*.webp):
 * the actual planner and Free Together, filled with the built-in fictional demo
 * data, at phone size, in light and dark (`-dark`). Re-run after a visible app change so the landing never
 * shows an outdated UI:
 *   npm run build:release && node scripts/landing-screens.mjs
 * The monthly budget is Pro, so its screen comes from a Pro preview build:
 *   NEXT_PUBLIC_PRO_PREVIEW=1 npm run build:release && rm -rf /tmp/out-pro && cp -r out /tmp/out-pro
 *   npm run build:release && PRO_OUT=/tmp/out-pro node scripts/landing-screens.mjs
 * Without PRO_OUT the budget pictures are left as they are.
 * The invite screen is the join page a guest sees, which needs a cloud build
 * (any URL works, nothing is sent):
 *   NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e npm run build:release && rm -rf /tmp/out-cloud && cp -r out /tmp/out-cloud
 *   npm run build:release && CLOUD_OUT=/tmp/out-cloud node scripts/landing-screens.mjs
 * Without CLOUD_OUT the invite pictures are left as they are.
 * ONLY=you,invite writes just those pictures (the others are still walked through).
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
  // First-run tour and What's new already seen, like a returning user; tips off.
  await ctx.addInitScript(() => {
    try { localStorage.setItem("wcw-guide", JSON.stringify({ tourDone: true, seen: "9999.0.0" })); } catch {}
    // In-context tips (WCW-106) stay out of the pictures.
    try { localStorage.setItem("wcw-tips", JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true })); } catch {}
  });
  return ctx.newPage();
}

const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const wanted = (name) => !ONLY || ONLY.has(name);

async function save(p, name, suffix) {
  if (!wanted(name)) return;
  await p.evaluate(() => window.scrollTo(0, 0));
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
  // Drop the date line above the greeting: the sign-up peek shows this top
  // slice, and a capture date ("Tuesday 15 December") looks stale a day later.
  await p.evaluate(() => {
    const eyebrow = document.querySelector("h1")?.previousElementSibling;
    if (eyebrow instanceof HTMLElement) eyebrow.style.display = "none";
  });
  await save(p, "today", suffix);

  // You: the person's own page (name, spaces, setup, reminders, backup).
  await p.goto(`${B}/app/you`, { waitUntil: "networkidle" });
  await p.getByRole("heading", { level: 1, name: "Emma" }).waitFor();
  await save(p, "you", suffix);

  const spaceId = (name) => p.evaluate((n) => JSON.parse(localStorage.getItem("wcw-data-v1")).spaces.find((s) => s.name === n).id, name);
  const home = await spaceId("Home");
  const crew = await spaceId("Thursday crew");

  await p.goto(`${B}/app/find-time?space=${home}`, { waitUntil: "networkidle" });
  await p.getByRole("heading", { level: 1, name: "Find time" }).waitFor();
  await save(p, "find-time", suffix);

  // Paint shifts (WCW-056): next month painted as a 2 early, 2 late, 2 night, 2 off rota.
  await p.goto(`${B}/app/paint`, { waitUntil: "networkidle" });
  await p.locator(".paint-grid").waitFor();
  await p.getByRole("button", { name: "Next month" }).click();
  const days = await p.locator(".paint-day").evaluateAll((els) => els.map((el) => el.dataset.day));
  const rota = ["Early", "Early", "Late", "Late", "Night", "Night", "Off", "Off"];
  let picked = "";
  for (const n of new Set(rota)) if ((await p.getByRole("button", { name: new RegExp(`^${n}`) }).getAttribute("aria-pressed")) === "true") picked = n;
  for (let i = 0; i < Math.min(days.length, 28); i++) {
    // Tapping the button already picked opens its editor, so only switch when the shift changes.
    if (picked !== rota[i % rota.length]) {
      picked = rota[i % rota.length];
      await p.getByRole("button", { name: new RegExp(`^${picked}`) }).click();
    }
    await p.locator(`.paint-day[data-day="${days[i]}"]`).click();
  }
  await save(p, "paint", suffix);

  for (const [id, tab, name] of [[crew, "polls", "poll"], [crew, "money", "split"], [home, "shopping", "home"], [home, "tasks", "chores"]]) {
    await p.goto(`${B}/app/space?id=${id}&tab=${tab}`, { waitUntil: "networkidle" });
    await p.getByRole("tabpanel").waitFor();
    // Start the picture at the tabs, so the list itself fills the phone.
    await p.setViewportSize({ width: VIEW.width, height: 1400 });
    const top = await p.getByRole("tabpanel").evaluate((el) => Math.max(0, el.getBoundingClientRect().top - 92));
    await p.waitForTimeout(600);
    const png = await p.screenshot({ clip: { x: 0, y: top, width: VIEW.width, height: VIEW.height } });
    if (wanted(name)) {
      await sharp(png).webp({ quality: 78 }).toFile(`${OUT}/${name}${suffix}.webp`);
      console.log("✓", name + suffix);
    }
    await p.setViewportSize(VIEW);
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
  // Show the public address in the picture, not the local test server.
  await a.getByRole("textbox", { name: "Link" }).evaluate((el, v) => { el.value = v; }, link.replace(/^https?:\/\/[^/]+/, "https://wecanwhen.app"));
  await save(a, "together-link", suffix);

  const g = await phone(scheme);
  await g.goto(link.replace(/^https?:\/\/[^/]+/, B), { waitUntil: "networkidle" });
  await g.getByLabel("Your name").fill("Sam");
  const cells = g.locator("button.ft-cell");
  for (const i of [1 * 4 + 2, 3 * 4 + 2, 3 * 4 + 3, 5 * 4 + 0]) await cells.nth(i).click();
  await g.getByRole("button", { name: /show our overlap/i }).click();
  await g.getByRole("heading", { level: 1, name: /together this week/ }).waitFor();
  await save(g, "together-result", suffix);

  // The story picture the guest can post or send (made on the phone).
  if (!suffix && wanted("together-card")) {
    const [dl] = await Promise.all([g.waitForEvent("download"), g.getByRole("button", { name: /save for story/i }).click()]);
    await sharp(await dl.path()).resize(540).webp({ quality: 80 }).toFile(`${OUT}/together-card.webp`);
    console.log("✓ together-card");
  }

  // Keeping it turns the link into a shared space on the guest's phone.
  await g.getByRole("button", { name: /keep it in wecanwhen/i }).click();
  await g.waitForURL(/\/app\/find-time/);
  await g.getByRole("heading", { name: "Find time" }).waitFor();
  await save(g, "together-kept", suffix);

}

// ---------- Monthly budget (Pro): Home's demo budget on Today, from a Pro preview build ----------
if (process.env.PRO_OUT && wanted("budget")) {
  const PRO_PORT = PORT + 1;
  const { server: proServer } = await startServer(process.env.PRO_OUT, PRO_PORT);
  for (const [scheme, suffix] of [["light", ""], ["dark", "-dark"]]) {
    const p = await phone(scheme);
    await p.goto(`http://localhost:${PRO_PORT}/app`, { waitUntil: "networkidle" });
    await p.getByLabel("What should we call you?").fill("Emma");
    await p.getByRole("button", { name: /demo data/i }).click();
    const card = p.locator('.today-widget[data-widget="budget"]');
    await card.getByRole("button", { name: "Edit budget" }).waitFor();
    // Start the picture just above the card, so the budget fills the phone.
    await p.setViewportSize({ width: VIEW.width, height: 2400 });
    const top = await card.evaluate((el) => Math.max(0, el.getBoundingClientRect().top + window.scrollY - 24));
    await p.waitForTimeout(600);
    const png = await p.screenshot({ clip: { x: 0, y: top, width: VIEW.width, height: VIEW.height } });
    await sharp(png).webp({ quality: 78 }).toFile(`${OUT}/budget${suffix}.webp`);
    console.log("✓", "budget" + suffix);
  }
  proServer.close();
}

// ---------- Invite: what a guest sees when they open Emma's invite link (cloud build) ----------
if (process.env.CLOUD_OUT && wanted("invite")) {
  const CLOUD_PORT = PORT + 2;
  const { server: cloudServer } = await startServer(process.env.CLOUD_OUT, CLOUD_PORT);
  for (const [scheme, suffix] of [["light", ""], ["dark", "-dark"]]) {
    const g = await phone(scheme);
    // Nothing reaches a real project: the page only needs the build to have cloud switched on.
    await g.context().route(/supabase\.co/, (r) => r.abort());
    await g.goto(`http://localhost:${CLOUD_PORT}/app/join#t=demo-invite&n=Home&by=Emma`, { waitUntil: "networkidle" });
    await g.getByRole("heading", { level: 1, name: /Join/ }).waitFor();
    await g.getByLabel("Your name").fill("Sam");
    await save(g, "invite", suffix);
  }
  cloudServer.close();
}

await browser.close();
server.close();
