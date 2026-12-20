// Tests for the Claude Code approval gate in .claude/hooks/guard-destructive.mjs.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { decide } from "../.claude/hooks/guard-destructive.mjs";

const bash = (command) => decide({ tool_name: "Bash", tool_input: { command } });
const sql = (query, server = "supabase") => decide({ tool_name: `mcp__${server}__execute_sql`, tool_input: { project_id: "x", query } });
const asks = (answer) => answer?.hookSpecificOutput?.permissionDecision === "ask";

describe("agent guard: shell commands", () => {
  it.each([
    "supabase db push",
    "npx supabase db reset --linked",
    "supabase migration repair --status reverted 20261216110000",
    "git push --force origin fix/x",
    "git push -f",
    "git push origin main",
    "git push origin HEAD:main",
    "git push origin --delete fix/old",
    "git push origin :fix/old",
    "git reset --hard origin/main",
    "git clean -fd",
    "git branch -D feat/x",
    "gh workflow run release.yml",
    `psql "$DB" -c "DROP TABLE spaces;"`,
    `psql "$DB" -c "delete from members;"`,
    "rm -rf supabase/migrations",
    "rm -rf ~",
  ])("asks before: %s", (command) => expect(asks(bash(command))).toBe(true));

  it.each([
    "npm run verify",
    "git push -u origin fix/agent-guardrails",
    "git push --force-with-lease origin fix/x",
    "git push origin HEAD:refs/heads/fix/x",
    "supabase db reset",
    "rm -rf node_modules out .next",
    "rm -rf /tmp/wcw-test",
    `grep -rn "drop table" scripts`,
    `psql "$DB" -c "select count(*) from spaces;"`,
    "git branch -d merged-branch",
  ])("lets through: %s", (command) => expect(bash(command)).toBeNull());
});

describe("agent guard: MCP tools", () => {
  it("asks before destructive or writing SQL on Supabase", () => {
    expect(asks(sql("drop table legacy_users;"))).toBe(true);
    expect(asks(sql("update spaces set plan = 'pro';"))).toBe(true);
    expect(asks(sql("insert into notes (id) values (1);", "claude_ai_Supabase"))).toBe(true);
  });
  it("lets read-only SQL through", () => {
    expect(sql("select id from spaces limit 5;")).toBeNull();
    expect(sql("-- drop table x\nselect 1;")).toBeNull();
  });
  it("asks before applying a migration straight to the project", () => {
    expect(asks(decide({ tool_name: "mcp__supabase__apply_migration", tool_input: { name: "x", query: "create table t();" } }))).toBe(true);
  });
  it("asks before destructive tools on any server", () => {
    expect(asks(decide({ tool_name: "mcp__Hostinger_Connector__execute-destructive", tool_input: {} }))).toBe(true);
    expect(asks(decide({ tool_name: "mcp__supabase__delete_branch", tool_input: {} }))).toBe(true);
    expect(asks(decide({ tool_name: "mcp__supabase__pause_project", tool_input: {} }))).toBe(true);
  });
  it("lets reads and other tools through", () => {
    expect(decide({ tool_name: "mcp__supabase__list_tables", tool_input: {} })).toBeNull();
    expect(decide({ tool_name: "Edit", tool_input: { file_path: "a", old_string: "drop table", new_string: "" } })).toBeNull();
  });
});

describe("agent guard: as a hook process", () => {
  it("prints an ask decision for a risky call and nothing for a safe one", () => {
    const run = (event) => execFileSync("node", [".claude/hooks/guard-destructive.mjs"], { input: JSON.stringify(event), encoding: "utf8" });
    expect(JSON.parse(run({ tool_name: "Bash", tool_input: { command: "supabase db push" } })).hookSpecificOutput.permissionDecision).toBe("ask");
    expect(run({ tool_name: "Bash", tool_input: { command: "ls" } })).toBe("");
    expect(run("not json")).toBe("");
  });
});
