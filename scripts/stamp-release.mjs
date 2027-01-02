#!/usr/bin/env node
/**
 * Stamps a static build (out/) with its release identity, after `next build`
 * and before the release guard:
 *  - writes out/version.json  { version, commit, builtAt, swVersion }
 *  - replaces the VERSION placeholder in out/sw.js with "<version>-<contenthash>"
 *  - writes the right <html lang> into the landings and guides that aren't English
 *  - lists the analytics files in out/sw.js (NEVER), which the worker must never
 *    cache ahead: only the page downloads them, after a Yes (WCW-225)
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
export const NEVER_PLACEHOLDER = /const NEVER = new Set\(\[[^\]\n]*\]\);/;
/** Found in posthog-js and in each add-on bundle it can load (exception autocapture, the rrweb recorder), and in no file of ours. */
export const ANALYTICS_MARK = "__PosthogExtensions__";
/**
 * Text that only posthog-js code carries. A script that has one of these but not the mark means
 * posthog-js changed: the build stops, instead of letting the worker cache analytics ahead.
 */
const ANALYTICS_HINTS = ["posthog-js", "rrweb"];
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
  return createHash("sha256").update(sw.replace(SW_PLACEHOLDER, "").replace(NEVER_PLACEHOLDER, "")).digest("hex").slice(0, 6);
}

const CHUNK_LISTS = /Promise\.all\(\[((?:"static\/chunks\/[\w.-]+\.(?:js|css)",?)+)\]\.map\(/g;

/**
 * The analytics scripts of a build, as the paths the worker sees (WCW-225). posthog.ts loads them
 * with import() after a Yes: each import() is a list of chunks in a loader that every page loads,
 * and the worker follows those lists when it caches the app. A chunk is analytics when it holds
 * ANALYTICS_MARK, or when it is loaded only together with one that does (posthog-js in parts).
 * The build stops when a page, or anything but a loader, names one: that would load analytics
 * before anyone answered (and leaving it out of the cache would break that page offline).
 */
export function analyticsChunks(dir, { required = false } = {}) {
  const files = listFiles(dir);
  const scripts = new Map(files.filter((f) => f.rel.startsWith("_next/static/") && f.rel.endsWith(".js")).map((f) => [f.rel, readFileSync(f.path, "utf8")]));
  const pages = files.filter((f) => /\.(html|txt)$/.test(f.rel)).map((f) => [f.rel, readFileSync(f.path, "utf8")]);
  const lists = [...scripts].flatMap(([rel, text]) =>
    [...text.matchAll(CHUNK_LISTS)].map((m) => ({ in: rel, names: [...m[1].matchAll(/static\/chunks\/[\w.-]+/g)].map((x) => `_next/${x[0]}`) })),
  );
  const namedBy = (rel) => pages.find(([, text]) => text.includes(`/${rel}`))?.[0];
  const marked = new Set([...scripts].filter(([, text]) => text.includes(ANALYTICS_MARK)).map(([rel]) => rel));
  for (let grew = true; grew; ) {
    grew = false;
    for (const list of lists.filter((l) => l.names.some((n) => marked.has(n)))) {
      for (const n of list.names) {
        // A list inside an analytics chunk is analytics code too: it runs only after a Yes.
        const elsewhere = namedBy(n) || lists.some((o) => !marked.has(o.in) && o.names.includes(n) && !o.names.some((x) => marked.has(x)));
        if (!marked.has(n) && !elsewhere) {
          marked.add(n);
          grew = true;
        }
      }
    }
  }
  for (const [rel, text] of scripts) {
    const hint = !marked.has(rel) && ANALYTICS_HINTS.find((h) => text.includes(h));
    if (hint) throw new Error(`${rel} has "${hint}" but not ${ANALYTICS_MARK}: posthog-js changed; update the analytics rule in scripts/stamp-release.mjs`);
  }
  for (const rel of marked) {
    const page = namedBy(rel);
    if (page) throw new Error(`${page} names the analytics script /${rel}: analytics must load only after a Yes`);
    const name = rel.slice("_next/".length);
    for (const [other, text] of scripts) {
      const loose = other !== rel && text.split(name).length - 1 !== lists.filter((l) => l.in === other && l.names.includes(rel)).length;
      if (loose) throw new Error(`${other} names the analytics script /${rel} outside a loader: analytics must load only after a Yes`);
    }
  }
  if (required && !marked.size) throw new Error(`no script has ${ANALYTICS_MARK}: posthog-js changed; update the analytics rule in scripts/stamp-release.mjs`);
  return [...marked].map((rel) => `/${rel}`).sort();
}

/** `requireAnalytics`: stop when no analytics script is found (a real build always bundles posthog-js). */
export function stamp(dir, { version, commit, builtAt = new Date().toISOString(), requireAnalytics = false }) {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error(`invalid version "${version}"`);
  const swPath = join(dir, "sw.js");
  const sw = readFileSync(swPath, "utf8");
  if (!SW_PLACEHOLDER.test(sw)) throw new Error("sw.js has no `const VERSION = \"…\";` line to stamp");
  if (!NEVER_PLACEHOLDER.test(sw)) throw new Error("sw.js has no `const NEVER = new Set([]);` line to stamp");
  const never = analyticsChunks(dir, { required: requireAnalytics });
  const swVersion = `${version}-${contentHash(dir)}${swTemplateHash(sw)}`;
  writeFileSync(swPath, sw.replace(SW_PLACEHOLDER, `const VERSION = "${swVersion}";`).replace(NEVER_PLACEHOLDER, `const NEVER = new Set(${JSON.stringify(never)});`));
  const info = { version, commit, builtAt, swVersion };
  writeFileSync(join(dir, "version.json"), JSON.stringify(info, null, 2) + "\n");
  return { ...info, never };
}

function gitShortSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

/**
 * Next has one root layout, so every page is exported as <html lang="en">. The landings and the guides in
 * another language say their own in the file too, for readers and crawlers that run no script (WCW-240).
 * Not /cs/t or /cs/vote: those follow the reader's phone.
 */
export function stampLang(dir) {
  const done = [];
  for (const f of listFiles(dir)) {
    const lang = /^(cs|pl|uk|bg)(?:\.html$|\/navody(?:\.html$|\/.+\.html$))/.exec(f.rel)?.[1];
    if (!lang) continue;
    writeFileSync(f.path, readFileSync(f.path, "utf8").replace('<html lang="en"', `<html lang="${lang}"`));
    done.push(f.rel);
  }
  return done.sort();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? "out";
  stampLang(dir); // before stamp(): it changes the content hash
  const { never, ...info } = stamp(dir, { version: process.env.APP_VERSION || "0.0.0-dev", commit: gitShortSha(), requireAnalytics: true });
  console.log(`✓ stamped ${dir}: version ${info.version}, service worker ${info.swVersion}, ${never.length} analytics scripts never cached ahead`);
}
