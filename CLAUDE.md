# WeCanWhen — agent operating guide (Claude, ChatGPT and any coding agent)

**Find time. Make plans. Do life together.** Private shared-life planner for couples, households, friends, families and trips. PWA-first. Brand v2: `docs/brand/BRAND-V2.md`.

## Read first, in this order
1. `RELEASE-STATUS.md`: what is actually built, tested, mocked and blocked.
2. `operations/BACKLOG.md`: the single working backlog (WCW-IDs).
3. `operations/DECISIONS.md`: the single decision log.
4. `docs/founder-kit/PRODUCT-CONTRACT.md` and `docs/founder-kit/BRAND-GUIDE.md`: these govern product, pricing hypotheses, privacy and design. They win over everything else, including design boards.
5. `docs/architecture/`: ADR-001…ADR-005.
6. `product/ACCEPTANCE.md`: release gates.
7. The company brain (tasks, Board, handoffs, lessons, operating rules) is the private repo `tsonkovv/wecanwhen-brain`, not this repo. Take task IDs only there, after pulling it.

## Company-wide execution rule (founder directive 2026-12-13)
We are a launch-focused startup. Execution over discussion, working software over documentation, customer value over feature count, measured results over speculative planning.
- Every task must help launch, acquire customers, earn revenue, retain users or reduce operational risk. Otherwise don't do it.
- Reuse what works. Make reversible decisions quickly. No unnecessary features, redesigns or infrastructure changes.
- Never trade security, privacy, data integrity or payment accuracy for speed.
- When blocked, pick up another independent task instead of waiting.
- Keep this repository current and respect founder approvals (below).
- Ship. Measure. Learn. Improve.

## Coordination between sessions
Several agent sessions work in parallel. Before starting:
- list open PRs and issues, and don't start an item another open PR or issue already covers;
- before editing a shared doc (`RELEASE-STATUS.md`, `BACKLOG.md`, `DECISIONS.md`) that an open PR also changes, rebase onto that PR or wait;
- take decision IDs only after checking `origin/main` and every open PR branch.

## Founder authority (never bypass)
The founder approves production deploys, billing activation, spending/purchases, destructive or data migrations, public messaging, and any change to pricing, plan caps, privacy or scope (record a decision first). No secrets in the repo, issues or PRs. No real customer or household data anywhere in this repo: fictional data only.

## Branches
- `main`: complete development workspace (code + internal docs). Protected; changes arrive by pull request.
- `feat/<wcw-id>-<topic>`, `fix/…`, `docs/…`: implementation branches → PR to `main`.
- `release`: **generated, public website files only** (static export of `main`). Never edit or merge into it by hand; it is written only by the *Release* and *Rollback* GitHub Actions, which only the founder (repository owner) can start. Hostinger serves `release` at https://wecanwhen.app. Runbook: `engineering/RELEASE-WORKFLOW.md`.

## Workflow for every task
1. Pick or open a GitHub issue tied to a backlog ID; say in it who is working on it (Claude / ChatGPT) to avoid collisions.
2. Branch from latest `main`. Keep PRs small and single-purpose.
3. Run before proposing: `npm run verify` (lint, tests, release build, typecheck, migration guard) and `npm run e2e` if UI, service worker or data code changed (see README). Changing the stored data shape needs a migration in `src/lib/domain/schema.ts`.
4. A hidden feature (gesture, hold, drag, typed shortcut) ships with its tip in the same PR: `engineering/TIPS.md`.
5. Update `RELEASE-STATUS.md`, `operations/BACKLOG.md` and, if a choice was made, `operations/DECISIONS.md` in the same PR.
6. In the PR, separate *built and tested* / *mocked* / *blocked* and list founder decisions needed. Never claim results you did not observe.
7. Review the other agent's PRs when asked; comment, don't force-push others' branches.

## Agent guardrails and tools (Claude Code)
- `.claude/hooks/guard-destructive.mjs` (wired in `.claude/settings.json`) stops Claude Code and asks a person before destructive or production actions: destructive or data-writing SQL (psql, Supabase MCP `execute_sql`), `apply_migration` straight to the project, `supabase db push`, force pushes, pushes to `main`/`release`, `git reset --hard`, recursive deletes, Release/Rollback runs, and any MCP tool named delete/destroy/reset. Don't route around it; tests: `scripts/agent-guard.test.mjs`.
- Current library docs: Context7 MCP (`.mcp.json`; add "use context7" to a prompt). Next.js docs live in `node_modules/next/dist/docs/`, Supabase docs through the Supabase MCP `search_docs`, Astryx through `npx astryx docs`.
- Skills: `grill-me` before building from a vague request or picking a stack piece; `wecanwhen-design` before any UI work.

## Working from a GitHub issue (@claude)
`.github/workflows/claude.yml` runs Claude when the owner or a collaborator mentions `@claude` in an issue, comment or review. In that run, on top of everything above:
- **Check first.** Read the open PRs and issues. If another open PR or issue already covers the work, say so in a comment and stop.
- **Branch + PR only.** Work on a `claude/*` branch from `main` and open or update a pull request. Never push to `main` or `release`, never merge (Plamen merges), never start Release, Rollback or any deploy.
- **Task IDs.** Use the backlog/brain ID written in the issue. The brain repo isn't available in this run, so don't invent or claim new WCW/T/D IDs; ask in the issue if none is given.
- **Needs Plamen's explicit yes first** (ask in the issue, then stop that part): money or spending, legal text, pricing or plan caps, live Stripe settings, messaging or emailing customers, publishing anything, privacy/security policy, data or destructive migrations.
- **Emilov's areas are off-limits:** invites, payments and the You screen. If the task needs a change there, describe it in the issue for Emilov instead of editing it.
- **Evidence before Done.** Don't call anything done without proof you observed: the commands you ran and their result (`npm run verify`), CI status, and screenshots or steps for UI changes. Split the PR into *built and tested* / *mocked* / *blocked*.

## Never on the public website
`release` must contain only the built site. `scripts/check-release.mjs` blocks docs, source, maps, env files and secret-looking strings; CI runs it on every PR. Don't weaken it without a decision record.

## Tech facts
Next.js 16 App Router, TypeScript, static export (`output: "export"`) served by Apache on Hostinger (`public/.htaccess` holds headers and clean URLs). Local-first data (`src/lib/store.ts`, localStorage) until the Supabase backend (EU project `wecanwhen`, Frankfurt) lands. Domain logic in `src/lib/domain` has no framework imports. Read `node_modules/next/dist/docs/` before writing Next.js code; this version differs from older training data.
