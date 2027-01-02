#!/usr/bin/env node
/**
 * Drops unused Astryx styles from a static build (out/), after `next build`
 * and before stamp-release.
 *
 * Astryx ships one precompiled stylesheet for its whole library (~320 KB,
 * render-blocking on every planner page). Its rules hang off StyleX atomic
 * class names (`x1a2b3c`), and compiled components always carry those names
 * as string literals. So a rule whose selector needs a StyleX class that no
 * shipped file mentions can never match, and is removed. Everything else
 * stays: rules without StyleX classes, @property, @keyframes, our own CSS.
 *
 * A pruned file gets a new name (its content hash), and every reference in
 * the build is rewritten, so a browser or service worker never serves an
 * older pruned copy under the same immutable URL. The original file is kept
 * as well, for a reference the rewrite can't reach (see pruneBuild).
 *
 * Usage: node scripts/prune-css.mjs out
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import postcss from "postcss";
import { listFiles } from "./lib/files.mjs";

const STYLEX_CLASS = /^x[0-9a-z]{4,9}$/;
const TEXT = /\.(js|html|txt|json|webmanifest)$/;

/** Every word-like token in the shipped scripts and pages. */
export function usedTokens(files) {
  const used = new Set();
  for (const f of files) {
    if (!TEXT.test(f.rel)) continue;
    for (const m of readFileSync(f.path, "utf8").matchAll(/[A-Za-z0-9_-]+/g)) used.add(m[0]);
  }
  return used;
}

/** Returns the pruned stylesheet, or null when nothing can be removed. */
export function pruneCss(css, used) {
  const root = postcss.parse(css);
  let removed = 0;
  root.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name)) return;
    const keep = rule.selectors.filter((sel) => {
      for (const m of sel.matchAll(/\.([A-Za-z0-9_-]+)/g)) if (STYLEX_CLASS.test(m[1]) && !used.has(m[1])) return false;
      return true;
    });
    if (keep.length === rule.selectors.length) return;
    removed++;
    if (keep.length) rule.selectors = keep;
    else rule.remove();
  });
  if (!removed) return null;
  // Remove @media / @supports / @layer blocks the pruning left empty (not `@layer a, b;` statements).
  let emptied = true;
  while (emptied) {
    emptied = false;
    root.walkAtRules((at) => {
      if (at.nodes && at.nodes.length === 0) { at.remove(); emptied = true; }
    });
  }
  return root.toString();
}

export function pruneBuild(dir) {
  const files = listFiles(dir);
  const used = usedTokens(files);
  const renames = new Map();
  for (const f of files) {
    if (!f.rel.startsWith("_next/static/") || !f.rel.endsWith(".css")) continue;
    const css = readFileSync(f.path, "utf8");
    if (!css.includes("--x-") && !/\.x[0-9a-z]{4,9}[^0-9a-z]/.test(css)) continue; // not a StyleX sheet
    const pruned = pruneCss(css, used);
    if (pruned === null) continue;
    const name = basename(f.rel, ".css");
    const next = `${name}-${createHash("sha256").update(pruned).digest("hex").slice(0, 8)}.css`;
    writeFileSync(join(dirname(f.path), next), pruned);
    // The original stays too: Next streams the page's RSC payload in chunks, and a
    // chunk boundary can fall inside "name.css" (seen 2026-12-19: "…677rx.c" | "ss"
    // on /app/add), so that one reference can't be rewritten and must still load.
    // Same name, same original content: no stale-copy risk.
    renames.set(`${name}.css`, next);
    console.log(`prune-css: ${f.rel} ${(css.length / 1024).toFixed(0)} KB -> ${next} ${(pruned.length / 1024).toFixed(0)} KB`);
  }
  if (!renames.size) return console.log("prune-css: nothing to prune");
  for (const f of listFiles(dir)) {
    if (!TEXT.test(f.rel)) continue;
    const text = readFileSync(f.path, "utf8");
    let out = text;
    for (const [from, to] of renames) out = out.split(from).join(to);
    if (out !== text) writeFileSync(f.path, out);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) pruneBuild(process.argv[2] || "out");
