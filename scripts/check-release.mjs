#!/usr/bin/env node
/**
 * Release guard: the `release` branch is public website content.
 * Fails if the build directory contains internal docs, source, maps,
 * env files or secret-looking strings, or is missing required PWA files,
 * or was not stamped with a release version (scripts/stamp-release.mjs).
 * Usage: node scripts/check-release.mjs out
 */
import { existsSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { listFiles } from "./lib/files.mjs";

const required = ["index.html", "app.html", "404.html", "offline.html", "manifest.webmanifest", "sw.js", "version.json", ".htaccess", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"];
// What the MCP server answers from (WCW-264). Asked for only beside mcp.php: a rollback checks older versions, without it.
const withMcp = ["llms.txt", "md/facts.json", "md/index.json", "md/index.markdown", ".well-known/mcp/server-card.json"];
const allowedExt = new Set([".html", ".txt", ".js", ".css", ".png", ".jpg", ".jpeg", ".webp", ".avif", ".svg", ".ico", ".webmanifest", ".woff2", ".woff", ".json", ""]);
const forbiddenName = /(^|\/)(docs|operations|product|engineering|history|scripts|src|e2e|supabase|\.github|\.claude|\.git|node_modules)(\/|$)|\.(md|mdx|ts|tsx|map|env|pem|key|lock|ya?ml|zip|sql)$|(^|\/)\.env|(^|\/)(CLAUDE|AGENTS|README|RELEASE-STATUS)\b/i;
const secretLike = [
  /sk_(live|test)_[0-9a-zA-Z]{10,}/, // Stripe secret key
  /rk_(live|test)_[0-9a-zA-Z]{10,}/, // Stripe restricted key
  /whsec_[0-9a-zA-Z]{10,}/, // Stripe webhook secret
  /service_role/i, // Supabase service role mention
  /sb_secret_[0-9A-Za-z_-]{10,}/, // Supabase secret API key
  /c2VydmljZV9yb2xl/, // base64 "service_role" inside a legacy Supabase JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /ghp_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,}/,
  /\bsbp_[0-9a-f]{20,}/, // Supabase personal access token
  /\bsntrys_[0-9A-Za-z_=+/-]{20,}/, // Sentry auth token
];
const internalMarkers = [/PRODUCT-CONTRACT/, /CEO-MASTER-PROMPT/, /DEVELOPER-MASTER-PROMPT/, /BRAND-GUIDE\.md/];

export function checkRelease(dir) {
  const problems = [];
  const files = listFiles(dir);
  const names = new Set(files.map((f) => f.rel));
  for (const r of required) if (!names.has(r)) problems.push(`missing required file: ${r}`);
  if (names.has("mcp.php")) for (const r of withMcp) if (!names.has(r)) problems.push(`mcp.php needs ${r}`);

  for (const f of files) {
    if (forbiddenName.test(f.rel)) problems.push(`forbidden path in public build: ${f.rel}`);
    const ext = extname(f.rel).toLowerCase();
    // sitemap.xml (WCW-193, Search Console): the one XML file, at the root only, scanned like text below.
    // For AI agents (WCW-264), also scanned: the pages' Markdown copies, in md/ only, and mcp.php, the one PHP file.
    const named = f.rel === "sitemap.xml" || f.rel === "mcp.php" || /^md\/([\w-]+\/)*[\w-]+\.markdown$/.test(f.rel);
    if (!allowedExt.has(ext) && !named) problems.push(`unexpected file type: ${f.rel}`);
    if (f.size > 2_000_000) problems.push(`file over 2 MB: ${f.rel}`);
    if ([".html", ".txt", ".js", ".css", ".json", ".webmanifest", ".xml", ".markdown", ".php", ""].includes(ext) && f.size < 5_000_000) {
      const text = readFileSync(f.path, "utf8");
      for (const re of secretLike) if (re.test(text)) problems.push(`secret-like content (${re}) in ${f.rel}`);
      for (const re of internalMarkers) if (re.test(text)) problems.push(`internal document reference (${re}) in ${f.rel}`);
    }
  }

  const manifestPath = join(dir, "manifest.webmanifest");
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (!manifest.start_url?.startsWith("/app")) problems.push("manifest start_url must open the app (/app)");
    if (manifest.display !== "standalone") problems.push("manifest display must be standalone");
    // Changing id or scope makes phones treat the app as a different app (reinstall, data split).
    if (manifest.id !== "/app") problems.push(`manifest id must stay "/app" (is ${JSON.stringify(manifest.id)})`);
    if (manifest.scope !== "/") problems.push(`manifest scope must stay "/" (is ${JSON.stringify(manifest.scope)})`);
  }

  const swPath = join(dir, "sw.js");
  if (existsSync(swPath)) {
    const sw = readFileSync(swPath, "utf8");
    const m = sw.match(/const VERSION = "([^"\n]*)";/);
    if (!m || m[1] === "unstamped") problems.push("sw.js VERSION is not stamped (run scripts/stamp-release.mjs)");
    if (/localStorage|indexedDB\.deleteDatabase/.test(sw)) problems.push("sw.js must not touch on-device data (localStorage/IndexedDB)");
  }

  const versionPath = join(dir, "version.json");
  if (existsSync(versionPath)) {
    const v = JSON.parse(readFileSync(versionPath, "utf8"));
    if (!v.version || !v.swVersion) problems.push("version.json must contain version and swVersion");
  }
  return { problems, files };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? "out";
  const { problems, files } = checkRelease(dir);
  if (problems.length) {
    console.error(`✗ release check failed (${problems.length}):\n  - ` + problems.join("\n  - "));
    process.exit(1);
  }
  console.log(`✓ release check passed: ${files.length} files, ${(files.reduce((n, f) => n + f.size, 0) / 1024).toFixed(0)} KB, no internal docs or secrets`);
}
