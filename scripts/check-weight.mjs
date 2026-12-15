#!/usr/bin/env node
/**
 * Page-weight budget (WCW-098, audit finding 02, WCW-D81).
 *
 * For each page of the built site, adds up the compressed size of every script its
 * HTML asks for (scripts marked nomodule are skipped: current browsers never fetch
 * them) and compares the total with a budget. Public pages, the ones a stranger
 * lands on from a link, a search or an ad, are gated: over budget fails the check.
 * The app's own pages are reported only; the service worker caches them after the
 * first visit.
 *
 *   node scripts/check-weight.mjs [dir=out]
 *
 * Over budget on purpose? Raise the number here in the same PR and say why in it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

/** Budgets in KB of gzip-compressed script. Measured on main 2026-12-15: landing 367, /t 180, text pages 147, /app 547. */
export const BUDGETS = [
  { page: "/", file: "index.html", kb: 385, gate: true },
  { page: "/t", file: "t.html", kb: 190, gate: true },
  { page: "/plan-with-friends", file: "plan-with-friends.html", kb: 155, gate: true },
  { page: "/couples-planner", file: "couples-planner.html", kb: 155, gate: true },
  { page: "/split-trip-costs", file: "split-trip-costs.html", kb: 155, gate: true },
  { page: "/shared-grocery-list", file: "shared-grocery-list.html", kb: 155, gate: true },
  { page: "/shifts", file: "shifts.html", kb: 155, gate: true },
  { page: "/privacy", file: "privacy.html", kb: 155, gate: true },
  { page: "/app", file: "app.html", kb: 575, gate: false },
];

/** Scripts a page's HTML refers to, without the nomodule ones. */
export function scriptsOf(html) {
  const skipped = new Set();
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
    if (!/\bnomodule\b/i.test(tag)) continue;
    const src = /\bsrc="([^"]+)"/i.exec(tag);
    if (src) skipped.add(src[1]);
  }
  const all = new Set(html.match(/\/_next\/static\/chunks\/[\w.~-]+\.js/g) ?? []);
  return [...all].filter((u) => !skipped.has(u)).sort();
}

/** { files, bytes } of compressed script for one built page; null when the page is not in the build. */
export function weigh(dir, file) {
  const path = join(dir, file);
  if (!existsSync(path)) return null;
  let bytes = 0;
  const files = scriptsOf(readFileSync(path, "utf8"));
  for (const u of files) {
    const f = join(dir, u);
    if (existsSync(f)) bytes += gzipSync(readFileSync(f)).length;
  }
  return { files: files.length, bytes };
}

/** Rows for every budgeted page, plus the ones that fail the gate. */
export function check(dir, budgets = BUDGETS) {
  const rows = budgets.map((b) => {
    const w = weigh(dir, b.file);
    const kb = w ? w.bytes / 1024 : null;
    return { ...b, files: w?.files ?? 0, got: kb, over: kb !== null && kb > b.kb };
  });
  return { rows, failed: rows.filter((r) => r.gate && (r.got === null || r.over)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? "out";
  const { rows, failed } = check(dir);
  console.log("Page weight (compressed script, first visit)");
  for (const r of rows) {
    const got = r.got === null ? "missing" : `${r.got.toFixed(0).padStart(4)} KB in ${String(r.files).padStart(2)} files`;
    const mark = r.got === null ? (r.gate ? "✗" : "·") : r.over ? (r.gate ? "✗" : "!") : "✓";
    console.log(`${mark} ${r.page.padEnd(22)} ${got}  (budget ${r.kb} KB${r.gate ? "" : ", reported only"})`);
  }
  if (failed.length) {
    console.error(`\n✗ ${failed.length} public page(s) over the weight budget. Load less before first paint, or raise the budget in scripts/check-weight.mjs and say why in the PR.`);
    process.exit(1);
  }
  console.log("\n✓ page weight within budget");
}
