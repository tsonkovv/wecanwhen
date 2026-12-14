#!/usr/bin/env node
/**
 * Stamps a static build (out/) with its release identity, after `next build`
 * and before the release guard:
 *  - writes out/version.json  { version, commit, builtAt, swVersion }
 *  - replaces the VERSION placeholder in out/sw.js with "<version>-<contenthash>"
 *
 * The service-worker version changes whenever any shipped file changes, so
 * installed apps always notice a new release (no manual "bump VERSION" step),
 * and an identical rebuild does not prompt users to update.
 * On-device data (localStorage) is never touched by the service worker.
 *
 * Usage: APP_VERSION=1.2.3 node scripts/stamp-release.mjs out
 */
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./lib/files.mjs";

export const SW_PLACEHOLDER = /const VERSION = "[^"\n]*";/;
// Files whose content is derived from the stamp itself are excluded from the hash.
const UNHASHED = new Set(["sw.js", "version.json", "RELEASE.txt"]);

export function contentHash(dir) {
  const h = createHash("sha256");
  for (const f of listFiles(dir)) {
    if (UNHASHED.has(f.rel)) continue;
    h.update(f.rel + "\0");
    h.update(readFileSync(f.path));
    h.update("\0");
  }
  return h.digest("hex").slice(0, 10);
}

/** sw.js has its own template; include it so a change to the worker itself also changes the version. */
function swTemplateHash(sw) {
  return createHash("sha256").update(sw.replace(SW_PLACEHOLDER, "")).digest("hex").slice(0, 6);
}

export function stamp(dir, { version, commit, builtAt = new Date().toISOString() }) {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error(`invalid version "${version}"`);
  const swPath = join(dir, "sw.js");
  const sw = readFileSync(swPath, "utf8");
  if (!SW_PLACEHOLDER.test(sw)) throw new Error("sw.js has no `const VERSION = \"…\";` line to stamp");
  const swVersion = `${version}-${contentHash(dir)}${swTemplateHash(sw)}`;
  writeFileSync(swPath, sw.replace(SW_PLACEHOLDER, `const VERSION = "${swVersion}";`));
  const info = { version, commit, builtAt, swVersion };
  writeFileSync(join(dir, "version.json"), JSON.stringify(info, null, 2) + "\n");
  return info;
}

function gitShortSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? "out";
  const info = stamp(dir, { version: process.env.APP_VERSION || "0.0.0-dev", commit: gitShortSha() });
  console.log(`✓ stamped ${dir}: version ${info.version}, service worker ${info.swVersion}`);
}
