#!/usr/bin/env node
/**
 * Database migration guard (Supabase, WCW-018). Runs in CI on every PR and in
 * the Release workflow. Passes trivially until supabase/migrations exists.
 *
 *   node scripts/check-migrations.mjs [base-ref]     (default base: origin/main)
 *
 * Rules
 *  1. File names: <14-digit timestamp>_<snake_case>.sql, unique timestamps.
 *  2. Append-only: a migration that exists on the base branch is never edited,
 *     renamed or deleted (it may already have run in production). Fix forward.
 *  3. New migrations sort after every existing one.
 *  4. Destructive SQL (DROP TABLE/COLUMN/SCHEMA/…, TRUNCATE, DELETE without
 *     WHERE, ALTER COLUMN … TYPE, RENAME) needs a line
 *       -- destructive-approved: WCW-Dnn
 *     naming a founder decision in operations/DECISIONS.md (CLAUDE.md: the
 *     founder approves destructive or data migrations). Prefer expand/contract.
 *  5. Every CREATE TABLE in the public schema enables row level security in the same file.
 *  6. No API keys (legacy JWT keys such as service_role, or sb_secret_ keys), JWTs
 *     or passwords in migration files. The role name service_role itself is fine:
 *     migrations grant to it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const DIR = "supabase/migrations";
const NAME = /^(\d{14})_[a-z0-9_]+\.sql$/;
export const DESTRUCTIVE = [
  /\bdrop\s+(table|column|schema|type|function|view|materialized\s+view|policy|trigger|index|extension)\b/i,
  /\btruncate\b/i,
  /\balter\s+table\b[^;]*\brename\b/i,
  /\balter\s+column\b[^;]*\btype\b/i,
  /\bdelete\s+from\b(?![^;]*\bwhere\b)[^;]*;/i,
  /\bupdate\s+\S+\s+set\b(?![^;]*\bwhere\b)[^;]*;/i,
];
const SECRET = [/sb_secret_[A-Za-z0-9_-]{10,}/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, /password\s*=\s*'[^']+'/i];

export const stripComments = (sql) => sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** Checks one migration's SQL; decisions is the text of operations/DECISIONS.md. */
export function checkSql(name, sql, decisions = "") {
  const problems = [];
  const body = stripComments(sql);
  if (DESTRUCTIVE.some((re) => re.test(body))) {
    const id = sql.match(/--\s*destructive-approved:\s*(WCW-D\d+)/i)?.[1];
    if (!id) problems.push(`${name}: destructive statement needs "-- destructive-approved: WCW-Dnn" (founder decision)`);
    else if (!new RegExp(`\\|\\s*${id}\\s*\\|`).test(decisions)) problems.push(`${name}: ${id} is not in operations/DECISIONS.md`);
  }
  for (const m of body.matchAll(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?([a-z0-9_."]+)/gi)) {
    const table = m[1].replace(/"/g, "");
    if (table.includes(".") && !table.startsWith("public.")) continue;
    const bare = table.replace(/^public\./, "");
    const rls = new RegExp(`alter\\s+table\\s+(?:only\\s+)?(?:"?public"?\\.)?"?${bare}"?\\s+enable\\s+row\\s+level\\s+security`, "i");
    if (!rls.test(body)) problems.push(`${name}: table ${bare} must enable row level security in the same migration`);
  }
  for (const re of SECRET) if (re.test(sql)) problems.push(`${name}: looks like it contains a secret (${re})`);
  return problems;
}

/** Compares migration file lists (and contents) between base and head. */
export function checkHistory(baseFiles, headFiles) {
  const problems = [];
  for (const [name, content] of baseFiles) {
    if (!headFiles.has(name)) problems.push(`${name}: released migration was deleted or renamed (fix forward with a new migration)`);
    else if (headFiles.get(name) !== content) problems.push(`${name}: released migration was edited (fix forward with a new migration)`);
  }
  const newest = [...baseFiles.keys()].sort().at(-1);
  for (const name of headFiles.keys()) {
    if (!NAME.test(name)) problems.push(`${name}: name must be <YYYYMMDDHHMMSS>_<snake_case>.sql`);
    if (!baseFiles.has(name) && newest && name < newest) problems.push(`${name}: new migration must sort after ${newest}`);
  }
  const stamps = [...headFiles.keys()].map((n) => n.slice(0, 14));
  for (const s of new Set(stamps)) if (stamps.filter((x) => x === s).length > 1) problems.push(`timestamp ${s} is used twice`);
  return problems;
}

function baseFilesFrom(ref) {
  try {
    execFileSync("git", ["rev-parse", "--verify", ref], { stdio: "ignore" });
  } catch {
    return null;
  }
  let list = "";
  try {
    list = execFileSync("git", ["ls-tree", "--name-only", `${ref}:${DIR}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return new Map();
  }
  return new Map(list.split("\n").filter((n) => n.endsWith(".sql")).map((n) => [n, execFileSync("git", ["show", `${ref}:${DIR}/${n}`], { encoding: "utf8" })]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = process.argv[2] ?? "origin/main";
  if (!existsSync(DIR)) {
    console.log(`✓ migration check: no ${DIR} yet (nothing to check)`);
    process.exit(0);
  }
  const head = new Map(readdirSync(DIR).filter((n) => n.endsWith(".sql")).map((n) => [n, readFileSync(join(DIR, n), "utf8")]));
  const decisions = existsSync("operations/DECISIONS.md") ? readFileSync("operations/DECISIONS.md", "utf8") : "";
  const baseFiles = baseFilesFrom(base);
  const problems = [];
  if (baseFiles === null) console.log(`  (base ${base} not found: history rules skipped)`);
  else problems.push(...checkHistory(baseFiles, head));
  for (const [name, sql] of head) if (!baseFiles?.has(name)) problems.push(...checkSql(name, sql, decisions));
  if (problems.length) {
    console.error(`✗ migration check failed (${problems.length}):\n  - ${problems.join("\n  - ")}`);
    process.exit(1);
  }
  console.log(`✓ migration check passed: ${head.size} migrations, ${baseFiles ? [...head.keys()].filter((n) => !baseFiles.has(n)).length : head.size} new`);
}
