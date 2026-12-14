#!/usr/bin/env node
/**
 * Release versioning and release notes, computed from Git tags (the source of
 * truth for released versions; package.json "version" is informational).
 *
 *   node scripts/release-meta.mjs version <patch|minor|major> [explicit]   → prints the next version
 *   node scripts/release-meta.mjs notes <version> [notes-file]            → writes Markdown release notes
 *   node scripts/release-meta.mjs source <tag>                            → prints the main commit a release tag was built from
 *
 * Release notes stay in the private repository (GitHub Release); the public
 * site only gets version.json and RELEASE.txt.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export const parse = (v) => {
  const m = String(v).replace(/^v/, "").match(SEMVER);
  return m ? m.slice(1, 4).map(Number) : null;
};
export const compare = (a, b) => {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
export const latest = (tags) => tags.filter(parse).sort(compare).at(-1)?.replace(/^v/, "") ?? null;

export function nextVersion(tags, bump = "patch", explicit = "") {
  const cur = latest(tags);
  if (explicit) {
    const v = explicit.replace(/^v/, "");
    if (!parse(v)) throw new Error(`"${explicit}" is not a version like 1.2.3`);
    if (tags.some((t) => t.replace(/^v/, "") === v)) throw new Error(`v${v} already exists; releases are never overwritten`);
    if (cur && compare(v, cur) <= 0) throw new Error(`${v} must be newer than the latest release ${cur}`);
    return v;
  }
  if (!cur) return "0.1.0";
  const [M, m, p] = parse(cur);
  if (bump === "major") return `${M + 1}.0.0`;
  if (bump === "minor") return `${M}.${m + 1}.0`;
  if (bump === "patch") return `${M}.${m}.${p + 1}`;
  throw new Error(`bump must be patch, minor or major (got "${bump}")`);
}

/** Tag messages read "WeCanWhen 1.2.3 (main@<sha>)"; newer ones also carry "source: <full sha>". */
export function sourceFromTagMessage(msg) {
  return msg.match(/source: ([0-9a-f]{40})/)?.[1] ?? msg.match(/main@([0-9a-f]{7,40})/)?.[1] ?? null;
}

const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...a) => {
  try {
    return git(...a);
  } catch {
    return null;
  }
};
const tags = () => (tryGit("tag", "-l", "v*") ?? "").split("\n").filter(Boolean);

function tagSource(tag) {
  const msg = tryGit("tag", "-l", "--format=%(contents)", tag) ?? "";
  const sha = sourceFromTagMessage(msg);
  return sha ? tryGit("rev-parse", "--verify", `${sha}^{commit}`) : null;
}

const schemaAt = (rev) => tryGit("show", `${rev}:src/lib/domain/schema.ts`)?.match(/CURRENT_SCHEMA = (\d+)/)?.[1] ?? null;

export function buildNotes(version) {
  const prevTag = tags().filter((t) => parse(t) && compare(t, version) < 0).sort(compare).at(-1);
  const prevSrc = prevTag ? tagSource(prevTag) : null;
  const range = prevSrc ? `${prevSrc}..HEAD` : "HEAD";
  const log = (tryGit("log", "--first-parent", "--no-merges", "--format=%h%x09%s", range) ?? "").split("\n").filter(Boolean);
  const merges = (tryGit("log", "--first-parent", "--merges", "--format=%h%x09%s", range) ?? "").split("\n").filter(Boolean);
  const entries = [...log, ...merges].map((l) => {
    const [sha, subject] = l.split("\t");
    return { sha, subject };
  });
  const group = (re) => entries.filter((e) => re.test(e.subject));
  const fixes = group(/^(fix|hotfix)\b|^WCW-\d+:?\s*fix|\bfix(es|ed)?\b/i);
  const docs = group(/^docs\b|\b(docs?|runbook|readme|status)\b/i).filter((e) => !fixes.includes(e));
  const changes = entries.filter((e) => !fixes.includes(e) && !docs.includes(e));
  const list = (xs) => (xs.length ? xs.map((e) => `- ${e.subject} (${e.sha})`).join("\n") : "- none");

  const migrations = prevSrc ? (tryGit("diff", "--name-only", "--diff-filter=A", prevSrc, "HEAD", "--", "supabase/migrations") ?? "").split("\n").filter(Boolean) : [];
  const swChanged = prevSrc ? !!tryGit("diff", "--name-only", prevSrc, "HEAD", "--", "public/sw.js") : true;
  const [schemaBefore, schemaNow] = [prevSrc ? schemaAt(prevSrc) : null, schemaAt("HEAD")];

  return [
    `## WeCanWhen ${version}`,
    "",
    prevTag ? `Changes since ${prevTag}${prevSrc ? ` (main@${prevSrc.slice(0, 7)} → main@${git("rev-parse", "--short=7", "HEAD")})` : ""}.` : "First tagged release.",
    "",
    "### Changes",
    list(changes),
    "",
    "### Fixes",
    list(fixes),
    "",
    "### Internal and documentation",
    list(docs),
    "",
    "### Upgrade and rollback notes",
    `- Installed apps update in place: users see “A new version is ready” and tap Update. No reinstall; on-device data is kept.`,
    `- Service worker logic ${swChanged ? "changed in this release — check the update path on a phone" : "unchanged (its cache version is re-stamped automatically)"}.`,
    `- On-device data schema: ${schemaNow ?? "?"}${schemaBefore && schemaBefore !== schemaNow ? ` (was ${schemaBefore} — rolling back below this release keeps data readable but newer fields are ignored)` : " (unchanged)"}.`,
    `- Database migrations: ${migrations.length ? migrations.map((m) => `\`${m}\``).join(", ") + " — apply and verify before this release goes live" : "none"}.`,
    "",
  ].join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, a, b] = process.argv.slice(2);
  try {
    if (cmd === "version") console.log(nextVersion(tags(), a || "patch", b || ""));
    else if (cmd === "notes") {
      const md = buildNotes(a);
      if (b) writeFileSync(b, md);
      else console.log(md);
    } else if (cmd === "source") console.log(tagSource(a) ?? "");
    else throw new Error("usage: release-meta.mjs version|notes|source …");
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
