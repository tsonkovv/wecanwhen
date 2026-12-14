/**
 * Founder HQ API core (WCW-037, WCW-D54).
 *
 * Runtime-neutral: no Deno, Node or SDK imports, only Web APIs (fetch Request/
 * Response, crypto.subtle). `hq-api/index.ts` wires it to Postgres and GitHub;
 * `supabase/tests/hq.test.ts` runs the same handler against a local Postgres.
 *
 * Who may call:
 *  - the founder, with HQ_FOUNDER_TOKEN (Founder HQ itself);
 *  - an agent lane (orchestrator, build, grow, money), each with its own token;
 *  - GitHub, on POST /github only, proven by the webhook's HMAC signature.
 * All rules about who may do what live in the database functions (hq schema);
 * this layer authenticates, validates shapes and maps GitHub events.
 */

export type Actor = "founder" | "github" | `agent:${Lane}`;
export type Lane = "orchestrator" | "build" | "grow" | "money";
export const LANES: readonly Lane[] = ["orchestrator", "build", "grow", "money"];

/** The only database functions the API may call, with their argument order. */
export interface HqDb {
  call(fn: HqFunction, args: unknown[]): Promise<unknown>;
}
export type HqFunction =
  | "brief" | "list_records" | "get_record" | "upsert_record" | "decide" | "link" | "unlink"
  | "start_run" | "finish_run" | "export" | "import" | "resolve_signal";

/** Postgres argument types of each function, in order. Used to build `select hq.fn($1::type, …)`. */
export const SIGNATURES: Record<HqFunction, readonly string[]> = {
  brief: ["timestamptz"],
  list_records: ["text", "text", "text", "int", "int"],
  get_record: ["uuid"],
  upsert_record: ["jsonb", "text", "int"],
  decide: ["uuid", "int", "text", "text", "int"],
  link: ["uuid", "uuid", "text", "text"],
  unlink: ["uuid", "uuid", "text", "text"],
  start_run: ["text", "uuid", "text", "text"],
  finish_run: ["uuid", "text", "text", "int", "text"],
  export: [],
  import: ["jsonb", "text"],
  resolve_signal: ["text", "text"],
};

/** SQL text and parameters for one call; objects are sent as JSON text. */
export function callSql(fn: HqFunction, args: unknown[]): { text: string; values: unknown[] } {
  const types = SIGNATURES[fn];
  if (!types || args.length !== types.length) throw new Error(`bad call ${fn}`);
  return {
    text: `select hq.${fn}(${types.map((t, i) => `$${i + 1}::${t}`).join(", ")}) as r`,
    values: args.map((v, i) => (types[i] === "jsonb" && v !== null ? JSON.stringify(v) : v)),
  };
}

export interface GitHubGateway {
  /** Comment on an issue or PR and add labels. Only called for repos in `repos`. */
  commentAndLabel(repo: string, number: number, body: string, labels: string[]): Promise<void>;
}

export interface HqConfig {
  founderTokenHash: string; // hex SHA-256 of HQ_FOUNDER_TOKEN
  agentTokenHashes: Partial<Record<Lane, string>>;
  githubWebhookSecret?: string;
  /** owner/name of repos GitHub may report about and HQ may write back to. */
  githubRepos: string[];
  allowedOrigins: string[];
}

export interface HqDeps {
  config: HqConfig;
  db: HqDb;
  github?: GitHubGateway;
}

export class HqError extends Error {
  constructor(public status: number, message: string, public code: string) {
    super(message);
  }
}

/** Maps a Postgres error (SQLSTATE) from the hq functions to an HTTP error. */
export function fromDbError(e: { code?: string; message?: string }): HqError {
  const msg = (e.message ?? "database error").replace(/^ERROR:\s*/, "");
  switch (e.code) {
    case "42501": return new HqError(403, msg, "forbidden");
    case "40001": return new HqError(409, msg, "stale");
    case "55000": return new HqError(409, msg, "conflict");
    case "P0002": return new HqError(404, msg, "not_found");
    case "22023": case "22P02": case "23514": case "23502": case "22007": case "22008":
      return new HqError(400, msg, "invalid");
    case "23505": return new HqError(409, msg, "duplicate");
    case "23503": return new HqError(400, msg, "unknown_reference");
    default: return new HqError(500, "Internal error", "internal");
  }
}

/* ------------------------------------------------------------------ crypto */

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

/** Constant-time comparison of two equal-length hex strings. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
}

/** Who is calling, from `Authorization: Bearer <token>`. Tokens are compared by hash. */
export async function authenticate(req: Request, config: HqConfig): Promise<Actor> {
  const m = /^Bearer\s+(\S{32,})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) throw new HqError(401, "Missing or malformed token", "unauthenticated");
  const h = await sha256Hex(m[1]);
  if (safeEqual(h, config.founderTokenHash)) return "founder";
  for (const lane of LANES) {
    const t = config.agentTokenHashes[lane];
    if (t && safeEqual(h, t)) return `agent:${lane}`;
  }
  throw new HqError(401, "Unknown token", "unauthenticated");
}

/* ------------------------------------------------------------------ GitHub mapping */

interface GhLabel { name: string }
interface GhIssueLike {
  number: number; title: string; body?: string | null; html_url: string; state: string; state_reason?: string | null;
  labels?: GhLabel[]; pull_request?: unknown; merged_at?: string | null;
}
interface GhWorkflowRunLike {
  name: string; head_branch: string; conclusion: string | null; status: string; html_url: string;
}
export interface GhEvent {
  name: string; // X-GitHub-Event
  payload: {
    action?: string;
    repository?: { full_name: string; default_branch?: string };
    issue?: GhIssueLike;
    pull_request?: GhIssueLike;
    workflow_run?: GhWorkflowRunLike;
  };
}

export type GithubAction =
  | { kind: "upsert"; record: Record<string, unknown> }
  | { kind: "resolve"; ref: string }
  | { kind: "ignore"; reason: string };

const AREAS = ["product", "data", "money", "growth", "users", "legal", "security", "agents", "company"];
const STATES_FROM_LABEL: Record<string, string> = { blocked: "blocked", "state:blocked": "blocked", "state:ready": "ready", "state:running": "running" };

/** Labels such as `level:L2`, `lane:build`, `area:money`, `P1`, `blocked`, `decision`, `production-alert`. */
export function readLabels(labels: GhLabel[] = []) {
  const out: { level?: string; next_actor?: string; area?: string; priority?: number; state?: string; decision: boolean; alert: boolean } =
    { decision: false, alert: false };
  for (const { name } of labels) {
    const n = name.trim().toLowerCase();
    let m: RegExpExecArray | null;
    if ((m = /^level:\s*l([0-3])$/.exec(n))) out.level = `L${m[1]}`;
    else if ((m = /^lane:\s*(orchestrator|build|grow|money)$/.exec(n))) out.next_actor = m[1];
    else if ((m = /^area:\s*([a-z]+)$/.exec(n)) && AREAS.includes(m[1])) out.area = m[1];
    else if ((m = /^(?:priority:\s*)?p([0-4])$/.exec(n))) out.priority = Number(m[1]);
    else if (STATES_FROM_LABEL[n]) out.state = STATES_FROM_LABEL[n];
    else if (n === "decision") out.decision = true;
    else if (n === "production-alert") out.alert = true;
  }
  return out;
}

const WCW = /\bWCW-(\d{3}[a-z]?)\b/;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function mapGithubEvent(ev: GhEvent, repos: string[]): GithubAction {
  const repo = ev.payload.repository?.full_name;
  if (!repo || !repos.includes(repo)) return { kind: "ignore", reason: "repository not allowed" };

  if (ev.name === "ping") return { kind: "ignore", reason: "ping" };

  if (ev.name === "issues" && ev.payload.action === "deleted") return { kind: "ignore", reason: "deleted issues are kept in HQ" };
  if (ev.name === "issues" && ev.payload.issue) {
    const i = ev.payload.issue;
    const l = readLabels(i.labels);
    const wcw = WCW.exec(i.title)?.[0];
    const closed = i.state === "closed";
    const record: Record<string, unknown> = {
      external_ref: `github:issue:${repo}#${i.number}`,
      kind: l.alert ? "signal" : l.decision ? "decision" : "task",
      title: clip(i.title, 200),
      body: clip(i.body ?? "", 20000),
      source_url: i.html_url,
      ...(wcw ? { wcw_id: wcw } : {}),
      ...(l.level ? { level: l.level } : {}),
      ...(l.next_actor ? { next_actor: l.next_actor } : {}),
      ...(l.area ? { area: l.area } : {}),
      ...(l.priority !== undefined ? { priority: l.priority } : l.alert ? { priority: 0 } : {}),
    };
    if (l.decision && !l.alert) {
      record.decision = { options: [{ label: "Approve" }, { label: "Reject" }] };
      record.next_actor = "founder";
    }
    if (closed) record.state = i.state_reason === "not_planned" ? "dismissed" : "done";
    else if (l.state) record.state = l.state;
    else if (l.alert) record.state = "ready";
    return { kind: "upsert", record };
  }

  if (ev.name === "pull_request" && ev.payload.pull_request) {
    const p = ev.payload.pull_request;
    const wcw = WCW.exec(p.title)?.[0];
    const state = p.state === "closed" ? (p.merged_at ? "done" : "dismissed") : "review";
    return {
      kind: "upsert",
      record: {
        external_ref: `github:pr:${repo}#${p.number}`,
        kind: "task",
        title: clip(`PR: ${p.title}`, 200),
        body: clip(p.body ?? "", 20000),
        source_url: p.html_url,
        state,
        next_actor: state === "review" ? "founder" : "none",
        ...(wcw ? { wcw_id: wcw } : {}),
      },
    };
  }

  if (ev.name === "workflow_run" && ev.payload.workflow_run && ev.payload.action === "completed") {
    const r = ev.payload.workflow_run;
    const defaultBranch = ev.payload.repository?.default_branch ?? "main";
    const ref = `github:workflow:${repo}:${r.name}`;
    const scheduled = r.head_branch === defaultBranch || r.name === "Production monitor";
    if (!scheduled) return { kind: "ignore", reason: "not the default branch" };
    if (r.conclusion === "success") return { kind: "resolve", ref };
    if (r.conclusion === "failure" || r.conclusion === "timed_out") {
      return {
        kind: "upsert",
        record: {
          external_ref: ref, kind: "signal", title: clip(`${r.name} failed on ${r.head_branch}`, 200),
          source_url: r.html_url, state: "ready", priority: 1, area: "product", next_actor: "build",
        },
      };
    }
    return { kind: "ignore", reason: `conclusion ${r.conclusion}` };
  }

  return { kind: "ignore", reason: `event ${ev.name}` };
}

/* ------------------------------------------------------------------ request handling */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 2_000_000; // import files can be large; everything else is small

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function cors(req: Request, config: HqConfig): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!origin || !config.allowedOrigins.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type, if-match",
    "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "access-control-max-age": "600",
    vary: "Origin",
  };
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HqError(413, "Body too large", "too_large");
  if (!text) return {};
  let v: unknown;
  try { v = JSON.parse(text); } catch { throw new HqError(400, "Body is not JSON", "invalid"); }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new HqError(400, "Body must be a JSON object", "invalid");
  return v as Record<string, unknown>;
}

const uuid = (v: unknown, name: string) => {
  if (typeof v !== "string" || !UUID.test(v)) throw new HqError(400, `${name} must be a UUID`, "invalid");
  return v;
};
const optInt = (v: unknown, name: string) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v)) throw new HqError(400, `${name} must be an integer`, "invalid");
  return v;
};
/** Version from `If-Match: "<n>"` or the body's `expected_version`. */
function expectedVersion(req: Request, body: Record<string, unknown>) {
  const h = req.headers.get("if-match");
  if (h) {
    const n = Number(h.replace(/^W\//, "").replace(/"/g, ""));
    if (!Number.isInteger(n)) throw new HqError(400, "If-Match must be a version number", "invalid");
    return n;
  }
  return optInt(body.expected_version, "expected_version");
}

const founderOnly = (actor: Actor) => {
  if (actor !== "founder") throw new HqError(403, "Founder only", "forbidden");
};

/** Parses `github:issue:owner/repo#12` → {repo, number}. */
export function parseGithubRef(ref: unknown): { repo: string; number: number } | null {
  if (typeof ref !== "string") return null;
  const m = /^github:(?:issue|pr):([\w.-]+\/[\w.-]+)#(\d+)$/.exec(ref);
  return m ? { repo: m[1], number: Number(m[2]) } : null;
}

async function db(d: HqDeps, fn: HqFunction, args: unknown[]) {
  try {
    return await d.db.call(fn, args);
  } catch (e) {
    throw fromDbError(e as { code?: string; message?: string });
  }
}

async function route(req: Request, d: HqDeps, path: string[]): Promise<Response> {
  const m = req.method;

  // GitHub webhooks authenticate with their signature, not a token.
  if (path[0] === "github" && path.length === 1) {
    if (m !== "POST") throw new HqError(405, "Method not allowed", "method");
    const secret = d.config.githubWebhookSecret;
    if (!secret) throw new HqError(404, "GitHub sync is off", "not_found");
    const raw = await req.text();
    if (raw.length > MAX_BODY) throw new HqError(413, "Body too large", "too_large");
    const sig = (req.headers.get("x-hub-signature-256") ?? "").replace(/^sha256=/, "");
    if (!safeEqual(sig, await hmacSha256Hex(secret, raw))) throw new HqError(401, "Bad signature", "unauthenticated");
    let payload: GhEvent["payload"];
    try { payload = JSON.parse(raw); } catch { throw new HqError(400, "Body is not JSON", "invalid"); }
    const action = mapGithubEvent({ name: req.headers.get("x-github-event") ?? "", payload }, d.config.githubRepos);
    if (action.kind === "upsert") return json(200, { ok: true, record: await db(d, "upsert_record", [action.record, "github", null]) });
    if (action.kind === "resolve") return json(200, { ok: true, resolved: await db(d, "resolve_signal", [action.ref, "github"]) });
    return json(202, { ok: true, ignored: action.reason });
  }

  const actor = await authenticate(req, d.config);
  const [a, b, c] = path;
  const url = new URL(req.url);
  const q = (k: string) => url.searchParams.get(k) || null;

  if (a === "me" && !b && m === "GET") return json(200, { actor });

  if (a === "brief" && !b && m === "GET") {
    const since = q("since");
    if (since && Number.isNaN(Date.parse(since))) throw new HqError(400, "since must be a date", "invalid");
    return json(200, await db(d, "brief", [since ?? new Date(Date.now() - 864e5).toISOString()]));
  }

  if (a === "records") {
    if (!b && m === "GET") {
      const limit = q("limit") ? Number(q("limit")) : 100;
      const offset = q("offset") ? Number(q("offset")) : 0;
      if (!Number.isInteger(limit) || !Number.isInteger(offset)) throw new HqError(400, "limit and offset must be integers", "invalid");
      return json(200, await db(d, "list_records", [q("kind"), q("state"), q("q"), limit, offset]));
    }
    if (!b && m === "POST") {
      const body = await readJson(req);
      delete body.expected_version;
      return json(201, await db(d, "upsert_record", [body, actor, null]));
    }
    if (b && !c && m === "GET") {
      const r = await db(d, "get_record", [uuid(b, "id")]);
      if (!r) throw new HqError(404, "Not found", "not_found");
      return json(200, r);
    }
    if (b && !c && m === "PATCH") {
      const body = await readJson(req);
      const v = expectedVersion(req, body);
      delete body.expected_version;
      return json(200, await db(d, "upsert_record", [{ ...body, id: uuid(b, "id") }, actor, v]));
    }
    if (b && c === "decide" && m === "POST") {
      founderOnly(actor);
      const body = await readJson(req);
      const choice = optInt(body.choice, "choice");
      if (choice === null) throw new HqError(400, "choice is required", "invalid");
      if (body.note !== undefined && body.note !== null && typeof body.note !== "string") throw new HqError(400, "note must be text", "invalid");
      const rec = (await db(d, "decide", [uuid(b, "id"), choice, (body.note as string) ?? null, actor, expectedVersion(req, body)])) as
        Record<string, unknown> & { decision?: { options?: { label?: string }[] } };
      // Mirror the answer to the GitHub issue, so the agent that watches it picks it up.
      let github: "posted" | "skipped" | "failed" = "skipped";
      const gh = parseGithubRef(rec.external_ref);
      if (gh && d.github && d.config.githubRepos.includes(gh.repo)) {
        const label = rec.decision?.options?.[choice]?.label ?? `option ${choice + 1}`;
        const note = typeof body.note === "string" && body.note.trim() ? `\n\n> ${body.note.trim().replace(/\n/g, "\n> ")}` : "";
        try {
          await d.github.commentAndLabel(gh.repo, gh.number, `**Founder decision:** ${label}${note}\n\n_Recorded in Founder HQ._`,
            [choice === 0 ? "approved" : "decided"]);
          github = "posted";
        } catch {
          github = "failed"; // the decision stands; HQ shows the GitHub step failed
        }
      }
      return json(200, { ...rec, github });
    }
  }

  if (a === "links" && !b && (m === "POST" || m === "DELETE")) {
    const body = await readJson(req);
    const kind = body.kind;
    if (kind !== "blocks" && kind !== "relates" && kind !== "handoff") throw new HqError(400, "kind must be blocks, relates or handoff", "invalid");
    await db(d, m === "POST" ? "link" : "unlink", [uuid(body.from_id, "from_id"), uuid(body.to_id, "to_id"), kind, actor]);
    return json(200, { ok: true });
  }

  if (a === "runs") {
    if (!b && m === "POST") {
      const body = await readJson(req);
      const lane = body.lane;
      if (typeof lane !== "string" || !LANES.includes(lane as Lane)) throw new HqError(400, "unknown lane", "invalid");
      if (actor !== "founder" && actor !== `agent:${lane}` && actor !== "agent:orchestrator") {
        throw new HqError(403, "An agent can only start runs in its own lane", "forbidden");
      }
      const rec = body.record_id === undefined || body.record_id === null ? null : uuid(body.record_id, "record_id");
      if (body.url !== undefined && body.url !== null && typeof body.url !== "string") throw new HqError(400, "url must be text", "invalid");
      return json(201, await db(d, "start_run", [lane, rec, body.url ?? null, actor]));
    }
    if (b && c === "finish" && m === "POST") {
      const body = await readJson(req);
      if (body.summary !== undefined && typeof body.summary !== "string") throw new HqError(400, "summary must be text", "invalid");
      return json(200, await db(d, "finish_run", [uuid(b, "id"), body.status, body.summary ?? "", optInt(body.cost_cents, "cost_cents"), actor]));
    }
  }

  if (a === "export" && !b && m === "GET") {
    founderOnly(actor);
    return json(200, await db(d, "export", []), { "content-disposition": 'attachment; filename="founder-hq-export.json"' });
  }
  if (a === "import" && !b && m === "POST") {
    founderOnly(actor);
    return json(200, await db(d, "import", [await readJson(req), actor]));
  }

  throw new HqError(404, "Not found", "not_found");
}

/** The Edge Function's request handler. `basePath` is the function's mount, e.g. "/hq-api". */
export function hqHandler(d: HqDeps, basePath = "/hq-api") {
  return async (req: Request): Promise<Response> => {
    const h = cors(req, d.config);
    if (req.method === "OPTIONS") return new Response(null, { status: h["access-control-allow-origin"] ? 204 : 403, headers: h });
    try {
      let p = new URL(req.url).pathname;
      const i = p.indexOf(basePath);
      if (i >= 0) p = p.slice(i + basePath.length);
      const res = await route(req, d, p.split("/").filter(Boolean));
      for (const [k, v] of Object.entries(h)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const err = e instanceof HqError ? e : new HqError(500, "Internal error", "internal");
      return json(err.status, { error: err.code, message: err.message }, h);
    }
  };
}
