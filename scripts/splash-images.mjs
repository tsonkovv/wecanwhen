#!/usr/bin/env node
/**
 * Renders the iPhone launch screens (apple-touch-startup-image) into public/splash/.
 * Without them, a Home Screen WeCanWhen opens on a blank white screen until the
 * page paints; with them, iOS shows the app's canvas and mark at once, in light
 * or dark to match the phone. Android builds its own splash from the manifest.
 *
 *   node scripts/splash-images.mjs   (then commit the PNGs; SPLASH in src/lib/splash.ts lists them)
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { SPLASH } from "../src/lib/splash.ts";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const icon = readFileSync("public/icons/icon.svg", "utf8").replace(/<\?xml[^>]*>/, "");
const CANVAS = { light: "#FFF7F3", dark: "#1A1225" };

mkdirSync("public/splash", { recursive: true });
const browser = await chromium.launch();
for (const s of SPLASH) {
  const page = await browser.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr });
  for (const mode of ["light", "dark"]) {
    // The mark sits a little above the middle, where the eye lands on a phone, at the size of a large app icon.
    await page.setContent(`<!doctype html><style>
      html,body{margin:0;width:${s.w}px;height:${s.h}px;background:${CANVAS[mode]};overflow:hidden}
      svg{position:absolute;left:50%;top:44%;width:104px;height:104px;transform:translate(-50%,-50%);
        filter:drop-shadow(0 10px 24px rgba(46,22,73,${mode === "dark" ? 0.5 : 0.18}))}
    </style>${icon}`);
    await page.screenshot({ path: `public/splash/${s.file(mode)}`, type: "png" });
  }
  await page.close();
}
await browser.close();
console.log(`Wrote ${SPLASH.length * 2} launch screens to public/splash/`);
