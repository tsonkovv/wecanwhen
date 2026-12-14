/**
 * Founder HQ API (WCW-037): the same handler the `hq-api` Edge Function serves,
 * against a real Postgres with every migration applied (scripts/pg-local.sh).
 * GitHub's HTTP API is faked in memory; webhook signatures are real HMACs.
 * The pure parts (auth, GitHub mapping) also run without a database.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import {
  callSql, hmacSha256Hex, hqHandler, mapGithubEvent, readLabels, sha256Hex,
  type GitHubGateway, type HqConfig, type HqDb,
} from "../functions/_shared/hq";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

const FOUNDER = "founder-token-for-local-tests-only-0000000000";
const BUILD = "build-agent-token-for-local-tests-only-00000000";
const WEBHOOK = "webhook-secret-local-tests";
const REPO = "example/app";

async function config(): Promise<HqConfig> {
  return {
    founderTokenHash: await sha256Hex(FOUNDER),
    agentTokenHashes: { build: await sha256Hex(BUILD) },
    githubWebhookSecret: WEBHOOK,
    githubRepos: [REPO],
    allowedOrigins: ["https://hq.example.test"],
  };
}

describe("GitHub mapping (no database)", () => {
  it("reads level, lane, area, priority and state labels", () => {
    expect(readLabels([{ name: "level:L2" }, { name: "lane:build" }, { name: "area:money" }, { name: "P1" }, { name: "blocked" }]))
      .toEqual({ level: "L2", next_actor: "build", area: "money", priority: 1, state: "blocked", decision: false, alert: false });
  });
  it("ignores repositories that are not allowed", () => {
    expect(mapGithubEvent({ name: "issues", payload: { repository: { full_name: "someone/else" } } }, [REPO]).kind).toBe("ignore");
  });
  it("turns a production alert into a top-priority signal", () => {
    const a = mapGithubEvent({ name: "issues", payload: {
      action: "opened", repository: { full_name: REPO },
      issue: { number: 3, title: "Production check failed", html_url: "https://github.com/example/app/issues/3", state: "open", labels: [{ name: "production-alert" }] },
    } }, [REPO]);
    expect(a).toMatchObject({ kind: "upsert", record: { kind: "signal", priority: 0, state: "ready", external_ref: "github:issue:example/app#3" } });
  });
  it("resolves a workflow signal when main is green again, ignores other branches", () => {
    const run = (conclusion: string, head_branch = "main") => mapGithubEvent({ name: "workflow_run", payload: {
      action: "completed", repository: { full_name: REPO, default_branch: "main" },
      workflow_run: { name: "CI", head_branch, conclusion, status: "completed", html_url: "https://github.com/example/app/actions/runs/1" },
    } }, [REPO]);
    expect(run("failure")).toMatchObject({ kind: "upsert", record: { kind: "signal", external_ref: "github:workflow:example/app:CI" } });
    expect(run("success")).toEqual({ kind: "resolve", ref: "github:workflow:example/app:CI" });
    expect(run("failure", "feat/x").kind).toBe("ignore");
  });
  it("casts every argument explicitly and sends objects as JSON", () => {
    expect(callSql("upsert_record", [{ a: 1 }, "founder", null])).toEqual({
      text: "select hq.upsert_record($1::jsonb, $2::text, $3::int) as r", values: ['{"a":1}', "founder", null],
    });
    expect(() => callSql("decide", [1])).toThrow();
  });
});

describe.skipIf(!DB)("Founder HQ API (Postgres)", () => {
  let pool: pg.Pool;
  let handle: (r: Request) => Promise<Response>;
  const posted: { repo: string; number: number; body: string; labels: string[] }[] = [];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: DB, max: 2 });
    await pool.query("delete from hq.links; delete from hq.agent_runs; delete from hq.events; delete from hq.records;");
    const db: HqDb = {
      async call(fn, args) {
        const { text, values } = callSql(fn, args);
        const c = await pool.connect();
        try {
          await c.query("begin");
          await c.query("set local role service_role");
          const r = await c.query(text, values);
          await c.query("commit");
          return r.rows[0]?.r ?? null;
        } catch (e) {
          await c.query("rollback");
          throw e;
        } finally {
          c.release();
        }
      },
    };
    const github: GitHubGateway = { async commentAndLabel(repo, number, body, labels) { posted.push({ repo, number, body, labels }); } };
    handle = hqHandler({ config: await config(), db, github });
  });
  afterAll(async () => pool?.end());

  const call = async (method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await handle(new Request(`https://x.supabase.co/functions/v1/hq-api${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };
  const webhook = async (event: string, payload: unknown, secret = WEBHOOK) => {
    const raw = JSON.stringify(payload);
    const res = await handle(new Request("https://x.supabase.co/functions/v1/hq-api/github", {
      method: "POST", body: raw,
      headers: { "x-github-event": event, "x-hub-signature-256": `sha256=${await hmacSha256Hex(secret, raw)}` },
    }));
    return { status: res.status, body: await res.json() };
  };

  it("refuses calls without a valid token", async () => {
    expect((await call("GET", "/brief", null)).status).toBe(401);
    expect((await call("GET", "/brief", "x".repeat(40))).status).toBe(401);
    expect((await call("GET", "/me", FOUNDER)).body).toEqual({ actor: "founder" });
    expect((await call("GET", "/me", BUILD)).body).toEqual({ actor: "agent:build" });
  });

  it("answers CORS only for Founder HQ's own origin", async () => {
    const ok = await handle(new Request("https://x/hq-api/brief", { method: "OPTIONS", headers: { origin: "https://hq.example.test" } }));
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://hq.example.test");
    const bad = await handle(new Request("https://x/hq-api/brief", { method: "OPTIONS", headers: { origin: "https://evil.example" } }));
    expect(bad.status).toBe(403);
  });

  it("runs the whole loop: agent proposes, founder approves, blocked work becomes ready", async () => {
    const dec = await call("POST", "/records", BUILD, {
      kind: "decision", title: "Late payments and trials", topic: "Pricing & payments", owner_role: "CFO",
      external_ref: "github:issue:example/app#40",
      decision: { options: [{ label: "Approve", consequence: "7 days grace" }, { label: "Reject" }], recommended: 0 },
      meta: { hq: { card: "to-decide" } },
    });
    expect(dec.status).toBe(201);
    const task = await call("POST", "/records", BUILD, { kind: "task", title: "Build grace period", level: "L2" });
    expect((await call("POST", "/links", BUILD, { from_id: dec.body.id, to_id: task.body.id, kind: "blocks" })).status).toBe(200);

    const brief = await call("GET", "/brief", FOUNDER);
    expect(brief.body.counts).toMatchObject({ to_decide: 1, blocked: 1 });
    expect(brief.body.root_blockers[0]).toMatchObject({ title: "Late payments and trials", unblocks: 1 });

    expect((await call("POST", `/records/${dec.body.id}/decide`, BUILD, { choice: 0 })).status).toBe(403);
    expect((await call("POST", `/records/${dec.body.id}/decide`, FOUNDER, { choice: 0 }, { "if-match": '"99"' })).status).toBe(409);
    const ok = await call("POST", `/records/${dec.body.id}/decide`, FOUNDER, { choice: 0, note: "Go ahead" });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ state: "done", released: 1, github: "posted" });
    expect(posted.at(-1)).toMatchObject({ repo: REPO, number: 40, labels: ["approved"] });
    expect(posted.at(-1)!.body).toContain("Approve");

    const t = await call("GET", `/records/${task.body.id}`, FOUNDER);
    expect(t.body.state).toBe("ready");
    expect(t.body.events.map((e: { type: string }) => e.type)).toContain("unblocked");

    const run = await call("POST", "/runs", BUILD, { lane: "build", record_id: task.body.id, url: "https://github.com/example/app/pull/41" });
    expect(run.status).toBe(201);
    expect((await call("POST", "/runs", BUILD, { lane: "grow" })).status).toBe(403);
    expect((await call("POST", `/runs/${run.body.id}/finish`, BUILD, { status: "succeeded", summary: "PR opened", cost_cents: 80 })).status).toBe(200);
    expect((await call("PATCH", `/records/${task.body.id}`, BUILD, { state: "done" })).status).toBe(403);
    expect((await call("PATCH", `/records/${task.body.id}`, BUILD, { state: "review", next_actor: "founder" })).status).toBe(200);
    expect((await call("PATCH", `/records/${task.body.id}`, FOUNDER, { state: "done" })).status).toBe(200);
  });

  it("validates input instead of passing it through", async () => {
    expect((await call("POST", "/records", FOUNDER, { kind: "task", title: "x", owner: "nobody" })).body.error).toBe("invalid");
    expect((await call("POST", "/records", FOUNDER, { kind: "nope", title: "x" })).status).toBe(400);
    expect((await call("GET", "/records/not-a-uuid", FOUNDER)).status).toBe(400);
    expect((await call("GET", "/records/00000000-0000-0000-0000-000000000000", FOUNDER)).status).toBe(404);
    expect((await call("POST", "/links", FOUNDER, { from_id: "a", to_id: "b", kind: "blocks" })).status).toBe(400);
    const bad = await handle(new Request("https://x/hq-api/records", { method: "POST", headers: { authorization: `Bearer ${FOUNDER}` }, body: "{" }));
    expect(bad.status).toBe(400);
  });

  it("keeps export and import for the founder only, and import is repeatable", async () => {
    expect((await call("GET", "/export", BUILD)).status).toBe(403);
    const exp = await call("GET", "/export", FOUNDER);
    expect(exp.body.format).toBe("wcw-hq");
    const n = exp.body.records.length;
    expect((await call("POST", "/import", BUILD, exp.body)).status).toBe(403);
    expect((await call("POST", "/import", FOUNDER, exp.body)).body.records).toBe(n);
    expect((await call("GET", "/export", FOUNDER)).body.records.length).toBe(n);
  });

  it("mirrors GitHub issues, PRs and CI, and rejects unsigned webhooks", async () => {
    const issue = {
      action: "opened", repository: { full_name: REPO },
      issue: { number: 50, title: "WCW-031 Repeating tasks", body: "", html_url: "https://github.com/example/app/issues/50", state: "open", labels: [{ name: "level:L2" }, { name: "lane:build" }] },
    };
    expect((await webhook("issues", issue, "wrong-secret")).status).toBe(401);
    const a = await webhook("issues", issue);
    expect(a.body.record).toMatchObject({ kind: "task", level: "L2", next_actor: "build", wcw_id: "WCW-031" });
    const closed = await webhook("issues", { ...issue, action: "closed", issue: { ...issue.issue, state: "closed", labels: [] } });
    expect(closed.body.record).toMatchObject({ state: "review", next_actor: "founder", level: "L2" });

    const fail = await webhook("workflow_run", { action: "completed", repository: { full_name: REPO, default_branch: "main" },
      workflow_run: { name: "CI", head_branch: "main", conclusion: "failure", status: "completed", html_url: "https://github.com/example/app/actions/runs/9" } });
    expect(fail.body.record).toMatchObject({ kind: "signal", state: "ready" });
    expect((await call("GET", "/brief", FOUNDER)).body.signals.length).toBe(1);
    const green = await webhook("workflow_run", { action: "completed", repository: { full_name: REPO, default_branch: "main" },
      workflow_run: { name: "CI", head_branch: "main", conclusion: "success", status: "completed", html_url: "https://github.com/example/app/actions/runs/10" } });
    expect(green.body.resolved).toBe(true);
    expect((await call("GET", "/brief", FOUNDER)).body.signals.length).toBe(0);

    const pr = await webhook("pull_request", { action: "closed", repository: { full_name: REPO },
      pull_request: { number: 51, title: "Fix sync", html_url: "https://github.com/example/app/pull/51", state: "closed", merged_at: "2026-12-14T20:00:00Z" } });
    expect(pr.body.record).toMatchObject({ state: "done", title: "PR: Fix sync" });
    expect((await webhook("issues", { ...issue, repository: { full_name: "someone/else" } })).status).toBe(202);
  });
});
