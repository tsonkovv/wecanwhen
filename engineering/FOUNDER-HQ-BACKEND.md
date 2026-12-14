# Founder HQ backend (WCW-037, WCW-D54)

Founder HQ is the founder's private cockpit (Today, Inbox, Agents, Brain, Company). It is not in this repository. This backend gives it one shared, durable place for its records, so the founder, the agent lanes and GitHub all work on the same list.

**Status:** built and tested locally. **Not deployed and not applied** to the Supabase project: that needs the founder's go (WCW-D54).

## What it is
- A private Postgres schema `hq` in the existing EU project `wecanwhen`: `records`, `links`, `events` (append-only), `agent_runs`. Migration `supabase/migrations/20261214090000_founder_hq.sql`.
- Nobody but `service_role` can touch it. The schema is not exposed to the Data API, every grant to `anon`/`authenticated` is revoked, and RLS is on with no policies. Planner users can never see it.
- One Edge Function, `hq-api`, which talks to Postgres directly (`SUPABASE_DB_URL`). Core logic: `supabase/functions/_shared/hq.ts` (runtime-neutral, tested in Node).

## One record type
| Field | Values |
|---|---|
| `kind` | `decision` · `task` · `signal` · `knowledge` |
| `area` | `product` · `data` · `money` · `growth` · `users` · `legal` · `security` · `agents` · `company` |
| `topic` | free text, e.g. HQ's Brain topics ("Pricing & payments") |
| `state` | `new` · `ready` · `running` · `blocked` · `review` · `done` · `dismissed` |
| `level` | `L0` automatic · `L1` do then tell · `L2` founder approves · `L3` founder only |
| `next_actor` | `founder` · `orchestrator` · `build` · `grow` · `money` · `ci` · `outside` · `none` |
| `owner_role` | HQ's role label, e.g. "CFO", "Claude Code" |
| `decision` | decisions only: `{options:[{label, consequence}], recommended, choice, note, decided_at, decided_by}` |
| `meta` | any HQ field this model doesn't name; kept as-is through import/export |
| `version` | increases on every change; send it back to avoid overwriting someone else's edit |

Links: `blocks`, `relates`, `handoff`. A `blocks` link marks the target `blocked`; when the blocker closes (or a decision is made), every target with no other open blocker moves to `ready`.

## Who can do what (enforced in the database)
| | Founder | Agent lane | GitHub webhook |
|---|---|---|---|
| Create and update records | yes | yes | mirrors issues/PRs/CI |
| Decide | yes | no | no |
| Change a decision's options, close a decision | yes | no | no |
| Lower a level | yes | no | ignored |
| Finish L2/L3 work | yes | no (send to `review`) | goes to `review` for the founder |
| Import / export | yes | no | no |
| Start runs | any lane | own lane (orchestrator: any) | no |

Stale writes (wrong `version`) are refused with 409, never overwritten. Every change is logged in `hq.events`.

## API
Base URL: `https://edfmfuavmqmrdsjeqjsu.supabase.co/functions/v1/hq-api`. Every call except `/github` sends `Authorization: Bearer <token>`.

| Method and path | Who | What |
|---|---|---|
| `GET /me` | any token | `{actor}`; use it to test a token |
| `GET /brief?since=<ISO>` | any | Today in one call: `counts`, `to_decide`, `root_blockers` (with `unblocks`), `since` (done, runs, cost), open `signals` |
| `GET /records?kind=&state=&q=&limit=&offset=` | any | Lists; `state=open` means not done/dismissed |
| `GET /records/:id` | any | One record with `blocked_by`, `blocks`, `related` and its last 50 `events` |
| `POST /records` | any | Create, or update when `id`/`external_ref` matches |
| `PATCH /records/:id` | any | Change fields; `If-Match: "<version>"` or `expected_version` |
| `POST /records/:id/decide` | founder | `{choice, note?}` → decision done, blocked work released; if the record came from a GitHub issue, posts a comment and the label `approved` (first option) or `decided` |
| `POST /links`, `DELETE /links` | any | `{from_id, to_id, kind}`; cycles refused |
| `POST /runs`, `POST /runs/:id/finish` | agents, founder | `{lane, record_id?, url?}` / `{status, summary?, cost_cents?}` |
| `GET /export`, `POST /import` | founder | `{format:"wcw-hq", version:1, records, links, runs}`; import is idempotent and never deletes |
| `POST /github` | GitHub (HMAC) | Webhook for `issues`, `pull_request`, `workflow_run` |

Errors: `{error, message}` with 400 `invalid`, 401 `unauthenticated`, 403 `forbidden`, 404 `not_found`, 409 `stale`/`conflict`.

### GitHub labels HQ understands
`decision` (issue becomes a decision card with Approve/Reject) · `production-alert` (top-priority signal) · `level:L0…L3` · `lane:orchestrator|build|grow|money` · `area:<area>` · `P0…P4` · `blocked`. `WCW-nnn` in a title fills `wcw_id`. A failed workflow on `main` (or the Production monitor) opens a signal; the next green run closes it.

## Connecting the existing Founder HQ
1. Export HQ's current data and convert it to the `wcw-hq` format (mapping per HQ screen: To decide → `decision`, Blockers/Queued → `task` with `state`, Brain records → `knowledge` with `topic`, Handoffs → `handoff` links, Releases/Financial records → `knowledge` in `company`/`money`). Anything without a column goes in `meta`. `POST /import`.
2. Point HQ's screens at `GET /brief` (Today), `GET /records` (Inbox/Agents/Brain), and Approve/Reject at `POST /records/:id/decide`.
3. Keep HQ's own storage as an offline cache if it has one; the backend is the source of truth.

## Founder setup (after approving WCW-D54)
1. Apply the migration (SQL editor or MCP), then run `supabase/tests/hq_test.sql`: it must end with `ALL PASSED (43 checks)`.
2. Generate tokens (e.g. `openssl rand -base64 48`) and set Edge Function secrets: `HQ_FOUNDER_TOKEN`, optional `HQ_AGENT_TOKENS` (`orchestrator=…,build=…`), `HQ_ALLOWED_ORIGINS` if HQ runs in a browser. Never commit them.
3. Deploy `hq-api` (`supabase functions deploy hq-api`; `verify_jwt = false` is set in `config.toml` because it uses its own tokens).
4. Optional GitHub sync: a repository webhook to `…/hq-api/github` with a secret (`HQ_GITHUB_WEBHOOK_SECRET`), events Issues, Pull requests, Workflow runs; `HQ_GITHUB_REPOS=tsonkovv/wecanwhen`. For decision write-back, a fine-grained token with Issues read/write on that repo only (`HQ_GITHUB_TOKEN`).

## Tests
- `supabase/tests/hq_test.sql`: 43 checks (access, authority, blocking and release, root blockers, runs, export/import round trip, GitHub never overriding HQ). Runs in CI's `database` job.
- `supabase/tests/hq.test.ts`: the HTTP handler end to end against Postgres (`npm run test:db`), with real webhook HMACs and a fake GitHub API; 5 pure tests also run in `npm test`.
