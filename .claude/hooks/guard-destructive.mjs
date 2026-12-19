#!/usr/bin/env node
/**
 * Claude Code PreToolUse hook: the human approval gate for destructive actions.
 *
 * CLAUDE.md: the founder approves destructive or data migrations, production
 * deploys and spending. The migration guard (scripts/check-migrations.mjs)
 * enforces that at pull-request time; this hook enforces it at the moment an
 * agent is about to act, including actions that never reach a PR (SQL through
 * the Supabase MCP server, a psql one-liner, a force push).
 *
 * It never blocks outright. It answers "ask", so Claude Code stops and shows
 * the person the reason; they approve or refuse in the prompt. Anything it
 * does not recognise passes through to the normal permission flow.
 *
 * Wired in .claude/settings.json. Test: npx vitest run scripts/agent-guard.test.mjs
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DESTRUCTIVE, stripComments } from "../../scripts/check-migrations.mjs";

const SQL_WRITE = /\b(insert\s+into|update\s+\S+\s+set|delete\s+from|alter|create|drop|truncate|grant|revoke|comment\s+on)\b/i;
const RUNS_SQL = /\b(psql|pgcli|supabase|pg_restore|sqlite3)\b/i;
const SAFE_RM = /^(\.\/)?(node_modules|out|\.next|dist|build|coverage|test-results|playwright-report|tmp|\.turbo|\.cache)(\/.*)?$|^\/tmp\//;

/** Rules for shell commands: [pattern, reason]. */
const BASH_RULES = [
  [/\bsupabase\s+db\s+push\b/i, "pushes migrations to the linked Supabase project (production database)"],
  [/\bsupabase\s+db\s+reset\b[^\n]*(--linked|--db-url)/i, "resets a remote Supabase database"],
  [/\bsupabase\s+migration\s+repair\b/i, "rewrites the remote migration history"],
  [/\bsupabase\s+(projects|functions|branches|secrets|storage)\s+(delete|unset|rm)\b/i, "deletes Supabase project resources"],
  [/\bgit\s+push\b[^\n]*(\s--force(?!-with-lease)\b|\s-f\b)/i, "force-pushes and can overwrite other people's commits"],
  [/\bgit\s+push\b[^\n]*(\s|:)(main|release)\b/i, "pushes straight to main or release (main is PR-only; release is written only by the Release/Rollback Actions)"],
  [/\bgit\s+push\b[^\n]*(\s--delete\b|\s-d\b|\s:[^\s:])/i, "deletes a remote branch"],
  [/\bgit\s+reset\s+--hard\b/i, "discards uncommitted work"],
  [/\bgit\s+clean\s+-\w*f/i, "deletes untracked files"],
  [/\bgit\s+branch\s+-D\b/, "force-deletes a branch"],
  [/\bgh\s+workflow\s+run\s+\S*(release|rollback)/i, "starts a production Release/Rollback (founder only)"],
  [/\bgh\s+(repo|release)\s+delete\b/i, "deletes a GitHub repository or release"],
];

function bashReason(command) {
  for (const [re, reason] of BASH_RULES) if (re.test(command)) return reason;
  if (RUNS_SQL.test(command) && DESTRUCTIVE.some((re) => re.test(command))) return "runs destructive SQL";
  const rm = command.match(/\brm\s+(-\w*r\w*f\w*|-\w*f\w*r\w*|--recursive\s+--force|--force\s+--recursive)\s+([^;&|]+)/i);
  if (rm) {
    const targets = rm[2].trim().split(/\s+/).map((t) => t.replace(/^["']|["']$/g, ""));
    if (targets.some((t) => !SAFE_RM.test(t))) return `recursively deletes ${targets.join(" ")}`;
  }
  return null;
}

function mcpReason(toolName, input) {
  const tool = toolName.split("__").pop() ?? "";
  const isSupabase = /supabase/i.test(toolName);
  if (isSupabase && tool === "apply_migration")
    return "applies a migration straight to the Supabase project, bypassing supabase/migrations and the CI migration guard";
  if (isSupabase && tool === "execute_sql") {
    const sql = stripComments(String(input?.query ?? ""));
    if (DESTRUCTIVE.some((re) => re.test(sql))) return "runs destructive SQL on the Supabase project";
    if (SQL_WRITE.test(sql)) return "writes to the Supabase project's data or schema (a data migration)";
    return null;
  }
  if (isSupabase && /^(reset_branch|merge_branch|rebase_branch|pause_project|restore_project|create_project|deploy_edge_function|create_edge_function_secret)$/.test(tool))
    return `changes the Supabase project (${tool})`;
  if (/destructive/i.test(tool) || /(^|_|-)(delete|destroy|drop|purge|truncate|reset|wipe)(_|-|$)/i.test(tool))
    return `is a destructive tool (${tool})`;
  return null;
}

/** Returns the hook's JSON answer, or null to let the normal permission flow decide. */
export function decide(event) {
  const name = String(event?.tool_name ?? "");
  const input = event?.tool_input ?? {};
  const reason = name === "Bash" ? bashReason(String(input.command ?? "")) : name.startsWith("mcp__") ? mcpReason(name, input) : null;
  if (!reason) return null;
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: `Approval needed: this ${reason}. WeCanWhen rule: a person approves destructive actions, data migrations and production changes (CLAUDE.md, Founder authority).`,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const answer = decide(JSON.parse(readFileSync(0, "utf8") || "{}"));
    if (answer) process.stdout.write(JSON.stringify(answer));
  } catch (error) {
    process.stderr.write(`guard-destructive: could not read the hook input (${error.message}); normal permissions apply\n`);
  }
  process.exit(0);
}
