// Founder HQ API (WCW-037). Routes and rules: ../_shared/hq.ts and the hq schema.
//
// Secrets come from Edge Function environment variables, never from the repo:
//   HQ_FOUNDER_TOKEN          long random string (≥ 32 chars) that Founder HQ sends as a Bearer token
//   HQ_AGENT_TOKENS           optional, "orchestrator=<token>,build=<token>,grow=<token>,money=<token>"
//   HQ_ALLOWED_ORIGINS        optional, comma-separated origins of Founder HQ if it runs in a browser
//   HQ_GITHUB_WEBHOOK_SECRET  optional, turns on POST /github (GitHub webhook secret)
//   HQ_GITHUB_REPOS           optional, comma-separated owner/name repos GitHub may report about
//   HQ_GITHUB_TOKEN           optional, fine-grained token (Issues: read/write) to mirror decisions as comments
//   SUPABASE_DB_URL is provided by Supabase. The hq schema is not exposed to the Data API,
//   so this function talks to Postgres directly.
import postgres from "npm:postgres@3";
import { callSql, hqHandler, sha256Hex, type GitHubGateway, type HqConfig, type HqFunction, type Lane, LANES } from "../_shared/hq.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};
const list = (k: string) => (Deno.env.get(k) ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const founderToken = env("HQ_FOUNDER_TOKEN");
if (founderToken.length < 32) throw new Error("HQ_FOUNDER_TOKEN must be at least 32 characters");

const agentTokenHashes: Partial<Record<Lane, string>> = {};
for (const pair of list("HQ_AGENT_TOKENS")) {
  const [lane, token] = pair.split("=");
  if (!LANES.includes(lane as Lane) || !token || token.length < 32) throw new Error(`bad HQ_AGENT_TOKENS entry for ${lane}`);
  agentTokenHashes[lane as Lane] = await sha256Hex(token);
}

const config: HqConfig = {
  founderTokenHash: await sha256Hex(founderToken),
  agentTokenHashes,
  githubWebhookSecret: Deno.env.get("HQ_GITHUB_WEBHOOK_SECRET") || undefined,
  githubRepos: list("HQ_GITHUB_REPOS"),
  allowedOrigins: list("HQ_ALLOWED_ORIGINS"),
};

const sql = postgres(env("SUPABASE_DB_URL"), { max: 3, prepare: false, idle_timeout: 20 });

const db = {
  async call(fn: HqFunction, args: unknown[]) {
    const { text, values } = callSql(fn, args);
    // Every hq function checks its actor; service_role is the only role allowed to run them.
    const rows = await sql.begin(async (tx) => {
      await tx.unsafe("set local role service_role");
      return await tx.unsafe(text, values as never[]);
    });
    return rows[0]?.r ?? null;
  },
};

const ghToken = Deno.env.get("HQ_GITHUB_TOKEN");
const github: GitHubGateway | undefined = ghToken
  ? {
    async commentAndLabel(repo, number, body, labels) {
      const h = { authorization: `Bearer ${ghToken}`, accept: "application/vnd.github+json", "user-agent": "founder-hq" };
      const base = `https://api.github.com/repos/${repo}/issues/${number}`;
      const c = await fetch(`${base}/comments`, { method: "POST", headers: h, body: JSON.stringify({ body }) });
      if (!c.ok) throw new Error(`comment ${c.status}`);
      const l = await fetch(`${base}/labels`, { method: "POST", headers: h, body: JSON.stringify({ labels }) });
      if (!l.ok) throw new Error(`labels ${l.status}`);
    },
  }
  : undefined;

Deno.serve(hqHandler({ config, db, github }));
