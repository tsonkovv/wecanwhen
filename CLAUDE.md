# WeCanWhen — agent operating guide (Claude, ChatGPT and any coding agent)

**Find time. Make plans. Do life together.** Private shared-life planner for couples, households, friends, families and trips. PWA-first. Brand v2: `docs/brand/BRAND-V2.md`.

## Read first, in this order
1. `RELEASE-STATUS.md`: what is actually built, tested, mocked and blocked.
2. `operations/BACKLOG.md`: the single working backlog (WCW-IDs).
3. `operations/DECISIONS.md`: the single decision log.
4. `docs/founder-kit/PRODUCT-CONTRACT.md` and `docs/founder-kit/BRAND-GUIDE.md`: these govern product, pricing hypotheses, privacy and design. They win over everything else, including design boards.
5. `docs/architecture/`: ADR-001…ADR-005.
6. `product/ACCEPTANCE.md`: release gates.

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
4. Update `RELEASE-STATUS.md`, `operations/BACKLOG.md` and, if a choice was made, `operations/DECISIONS.md` in the same PR.
5. In the PR, separate *built and tested* / *mocked* / *blocked* and list founder decisions needed. Never claim results you did not observe.
6. Review the other agent's PRs when asked; comment, don't force-push others' branches.

## Never on the public website
`release` must contain only the built site. `scripts/check-release.mjs` blocks docs, source, maps, env files and secret-looking strings; CI runs it on every PR. Don't weaken it without a decision record.

## Tech facts
Next.js 16 App Router, TypeScript, static export (`output: "export"`) served by Apache on Hostinger (`public/.htaccess` holds headers and clean URLs). Local-first data (`src/lib/store.ts`, localStorage) until the Supabase backend (EU project `wecanwhen`, Frankfurt) lands. Domain logic in `src/lib/domain` has no framework imports. Read `node_modules/next/dist/docs/` before writing Next.js code; this version differs from older training data.
