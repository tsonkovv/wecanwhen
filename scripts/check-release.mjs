#!/usr/bin/env node
/**
 * Release guard: the `release` branch is public website content.
 * Fails if the build directory contains internal docs, source, maps,
 * env files or secret-looking strings, or is missing required PWA files.
 * Usage: node scripts/check-release.mjs out
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const dir = process.argv[2] ?? "out";
const required = ["index.html", "app.html", "404.html", "offline.html", "manifest.webmanifest", "sw.js", ".htaccess", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
const allowedExt = new Set([".html", ".txt", ".js", ".css", ".png", ".jpg", ".jpeg", ".webp", ".avif", ".svg", ".ico", ".webmanifest", ".woff2", ".woff", ".json", ""]);
const forbiddenName = /(^|\/)(docs|operations|product|engineering|history|scripts|src|e2e|\.github|\.claude|node_modules)(\/|$)|\.(md|mdx|ts|tsx|map|env|pem|key|lock|ya?ml|zip)$|(^|\/)\.env|(^|\/)(CLAUDE|AGENTS|README|RELEASE-STATUS)\b/i;
const secretLike = [
  /sk_(live|test)_[0-9a-zA-Z]{10,}/, // Stripe secret key
  /rk_(live|test)_[0-9a-zA-Z]{10,}/, // Stripe restricted key
  /whsec_[0-9a-zA-Z]{10,}/, // Stripe webhook secret
  /service_role/i, // Supabase service role mention
  /sb_secret_[0-9A-Za-z_-]{10,}/, // Supabase secret API key
  /c2VydmljZV9yb2xl/, // base64 "service_role" inside a legacy Supabase JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /ghp_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,}/,
];
const internalMarkers = [/PRODUCT-CONTRACT/, /CEO-MASTER-PROMPT/, /DEVELOPER-MASTER-PROMPT/, /BRAND-GUIDE\.md/];

const problems = [];
const files = [];
(function walk(d) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else files.push({ rel: relative(dir, p).split("\\").join("/"), size: st.size, path: p });
  }
})(dir);

const names = new Set(files.map((f) => f.rel));
for (const r of required) if (!names.has(r)) problems.push(`missing required file: ${r}`);

for (const f of files) {
  if (forbiddenName.test(f.rel)) problems.push(`forbidden path in public build: ${f.rel}`);
  const ext = extname(f.rel).toLowerCase();
  if (!allowedExt.has(ext)) problems.push(`unexpected file type: ${f.rel}`);
  if (f.size > 2_000_000) problems.push(`file over 2 MB: ${f.rel}`);
  if ([".html", ".txt", ".js", ".css", ".json", ".webmanifest", ""].includes(ext) && f.size < 5_000_000) {
    const text = readFileSync(f.path, "utf8");
    for (const re of secretLike) if (re.test(text)) problems.push(`secret-like content (${re}) in ${f.rel}`);
    for (const re of internalMarkers) if (re.test(text)) problems.push(`internal document reference (${re}) in ${f.rel}`);
  }
}

const manifest = JSON.parse(readFileSync(join(dir, "manifest.webmanifest"), "utf8"));
if (!manifest.start_url?.startsWith("/app")) problems.push("manifest start_url must open the app (/app)");
if (manifest.display !== "standalone") problems.push("manifest display must be standalone");

if (problems.length) {
  console.error(`✗ release check failed (${problems.length}):\n  - ` + problems.join("\n  - "));
  process.exit(1);
}
console.log(`✓ release check passed: ${files.length} files, ${(files.reduce((n, f) => n + f.size, 0) / 1024).toFixed(0)} KB, no internal docs or secrets`);
