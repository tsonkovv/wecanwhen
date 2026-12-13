# Release status — WeCanWhen 0.3.1 live · continuous delivery on main (WCW-021) — 2026-12-13

## Live
- **https://wecanwhen.app serves the GitHub `release` build 0.3.1** (brand v2, service-worker cache v4). Checked earlier today from the agent container: `/`, `/app`, `/app/find-time`, manifest, brand files and icons return 200; unknown paths 404; `.htaccess` 403.
- Hostinger (checked via its API today): SSL active (lifetime certificate), HTTPS redirect on, CDN off (turn back on in hPanel once its certificate is issued), server cache off. **No Git auto-deployment, no linked repository, no Git SSH key**: every deploy so far was an archive upload of the `release` tree.
- The old v0.0.4 demo and its leftover folders are gone from the server; their source is in `history/legacy-v0.0.4/`.
- Vercel: no WeCanWhen project in the connected Vercel team. Not used.

## Backend (in progress, not released)
- Supabase project `wecanwhen` (EU) has the core schema with row-level security; 26/26 isolation tests pass (`supabase/tests/rls_test.sql`). No real users yet.
- Sign-in client: PR #10 (`src/lib/cloud/`). A full sign-in needs the founder's email-template change, and SMTP for non-team addresses: see `engineering/SUPABASE.md`.

## GitHub
- Repository **private** (WCW-D16). Releases so far: v0.2.0, v0.3.0, v0.3.1 on `release`, started by the founder.

## Continuous delivery (WCW-021, this branch)
**Built and tested locally (agent container, Node 22, Chromium 1.63)**
- `npm run verify`: lint 0 errors, 34 unit tests pass (16 domain, 6 schema migration, 12 release/versioning/migration guard), stamped static build, release guard, typecheck, migration guard.
- `npm run e2e`: core journey 21/21 and the new PWA update/rollback suite 14/14 (update offered, data byte-identical after update and after rollback, old caches removed, unvisited page works offline after the update, version shown in You).
- Local smoke test 27/27 and browser check against the build served like Hostinger.
- Rollback staging tested on the real `v0.3.1` tag: guard passes with a generated `version.json`.
- Release notes generated from the real tag history (v0.3.0 → v0.3.1). Workflows pass `actionlint`.

**Not yet run on GitHub:** the new CI jobs, Release, Rollback and Production monitor have only been checked locally and with `actionlint`. The first PR run and the next founder-started release are their first real runs.

**Not verified from here:** wecanwhen.app itself. The agent container cannot resolve the domain through its network proxy, so the live smoke test runs only on GitHub's runners. 0.3.1 has no `version.json`, so the production monitor will report that one check failing until the first release from this pipeline (0.3.2) is deployed.

**Blocked / founder**
- Hostinger GitHub auto-deploy (WCW-D38): connect GitHub in hPanel, restricted to this repository. Until then each release needs the archive upload (now attached to every GitHub Release).
- Decisions WCW-D37–D40 proposed.
- **Verified 2026-12-13 18:20 UTC (Hostinger file read):** `public_html/RELEASE.txt` on wecanwhen.app reads "WeCanWhen 0.3.1, Built from main@56e07d0", matching the `release` branch.
- **https://wecanwhen.app serves the GitHub `release` build** (0.3.x, brand v2). Checked from the agent container: `/`, `/app`, `/app/find-time`, manifest, brand files and icons return 200; unknown paths 404; `.htaccess` 403; title "WeCanWhen · Find time. Make plans. Do life together."
- The site did not load at first because Hostinger's CDN had no certificate yet for the new domain. The CDN was turned off (DNS now points straight at the server, which has a valid certificate). Turn it back on in hPanel later, once its certificate is issued.
- 0.3.1 bumps the service-worker cache (v4) so phones that opened 0.2.0 pick up the new icons.

## GitHub
- Repository is **private** (WCW-D16). `main` pushed; **CI passed on GitHub** (run 49131291675).
- **Release 0.2.0 published** to the `release` branch, tag `v0.2.0` (run 49131463280, started on the founder's instruction). The published tree holds only the built site, 98 files, 1.4 MB; the release guard passed on it.
- **Deployed to wecanwhen.app (2026-12-13 16:06 UTC):** the exact `release` v0.2.0 tree was zipped, uploaded to Hostinger and deployed with *Deploy static site archive* (job succeeded). Server listing afterwards: only release files (including `.htaccess`, `sw.js`, `RELEASE.txt`). The v0.0.4 files, `demo/` and `wecanwhen-hostinger-demo/` are gone; their source is preserved in `history/legacy-v0.0.4/`.
- Hostinger is still not connected to GitHub, so deploys are agent uploads of the `release` tree, not auto-deploy.

## On main (this version)
**Built and tested**
- Landing page (`/`) with interactive overlap demo, how it works, features, privacy, pricing (Pro "coming later", not purchasable), install guide, FAQ.
- Planner (`/app`): onboarding or demo data; spaces with Free caps (2 owned shared spaces, 8 people); Find time (rolling 7 days, tap free/busy with presets incl. night shifts, confirmed vs possible windows, unknown never free); plan from a window; date polls with voting and confirm-to-event (ties need an explicit choice); calendar; tasks; shopping (bulk, quantities); notes; expenses with exact splits, balances, settle-up; theme; backup export/restore; delete all.
- Installed PWA opens `/app`; the app shell works offline; the service worker removes the v0.0.4 demo caches.
- Static export for Hostinger with `.htaccess` (headers, clean URLs, 404).
- Release workflow: CI, founder-approved Release action → `release` branch, release guard (extended by WCW-021 above).
- Evidence: 16 unit tests pass; lint 0 errors; static build passes; release guard passes on the build and catches planted leaks; 21-step Chromium e2e (iPhone 13 emulation) passes against the static export served with clean URLs, including offline launch and simulated home-screen launch. Publish step tested against a local Git remote (first release, follow-up release, tags).

**Sample or local only:** all data stays on the device. People in a space are names, not accounts. No sync, invites, guest links, Czech UI, push, or billing.

**Blocked**
- Original household repository (WCW-001).
- Hostinger↔GitHub connection for automatic deploys (WCW-D38, see above).
- Real iPhone/Android verification, including the update prompt on an installed app.

**Not verified:** the new `.htaccess` rules (dot-directories refused, `version.json` not cached) on Hostinger until 0.3.2 is live; real-device install and update.

## In review: WCW-018 slice 2, account sign-in (branch `feat/wcw-018-auth-client`)
**Built and tested:** Supabase client (`src/lib/cloud/`) that is **off unless** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set at build time; refuses secret and service keys; the library is lazy-loaded only when on. "Account (early access)" on the You page: sign in or sign up with a one-time **email code** (no password; codes instead of links because links open outside the installed PWA on iOS); sign out on this device. Signing in does not upload or change on-device data. Evidence: 6 new unit tests (22 total pass); new 9-step browser e2e `e2e/account.cjs` against a cloud-configured build with Supabase Auth intercepted (code request, wrong code, sign-in, reload, sign-out); existing 21-step e2e passes with cloud off; release guard passes; read-only check on the live project: `anon` has no privileges on any public table and RLS is on for all 15 tables.
**Not tested:** real email delivery and a real sign-in against the live project (this container cannot reach supabase.co over HTTPS).
**Blocked on founder:** Supabase email template must include the code (`{{ .Token }}`); custom SMTP for production sending volume; build variables for the Release action.
**Schema:** core schema v1 (`core_schema`) was applied to the Supabase project from a parallel session (WCW-018 slice 1); its migration file and RLS tests are expected in that session's PR, not this one.
## Billing (WCW-010, branch `feat/wcw-010-stripe-billing`)
**Built and tested (locally and in CI):** billing migration on top of the live core schema; Edge Functions `billing-checkout`, `billing-portal`, `stripe-webhook` (Deno type-checked); 21 lifecycle tests against Postgres with real Stripe signature verification: payment, failed payment + 7-day grace + recovery, cancel at period end, expiry keeps all people and data, full/partial refund, unauthorized users and spaces, duplicate and out-of-order webhooks, bad signatures, live-mode refusal. Pro page and landing show approved EUR/CZK prices and renewal terms; Pro stays "not on sale" until `NEXT_PUBLIC_BILLING_ENABLED`.
**Fake in tests:** the Stripe HTTP API (no Stripe account or network from the agent container).
**Blocked / founder:** Stripe test account + key; applying the migration to Supabase; deploying functions; sign-in UI (WCW-018) for the purchase form; live billing, tax and legal review. See `engineering/BILLING.md`.
## In review: WCW-013 account export and deletion (branch `feat/wcw-013-account-export-delete`, stacked on #11)
**Built and tested (local Postgres 16 + CI Postgres 17, not the live project):** migration `20261213190000_account_privacy.sql` with `export_my_data`, `transfer_ownership` and `delete_my_account` (rule WCW-D33), plus fixes for two bugs in the applied schema: any account in a shared space could not be deleted, and spaces with expenses could not be deleted. 19 new SQL checks plus the 26 existing ones pass; the new tests fail without the migration.
**Blocked on founder:** applying the migration to the live project; approving WCW-D33. **Next:** Export and Delete account buttons on /app/you (after #10 merges).
**Not verified:** real-device install on iPhone and Android (WCW-011/015).

## Internal tooling (not part of the public site)
- WCW-020: draft-only marketing, SEO, support and product agents added in `.claude/agents/`. Not yet tried in a session.
- WCW-024: pre-launch social campaign approval pack in `docs/drafts/marketing/prelaunch-campaign/` (drafts and rendered carousel PNGs, not published). Docs only; not part of the release build.

## Next
Merge WCW-021 → founder connects Hostinger to GitHub (D38) → release 0.3.2 through the new pipeline → device checks (WCW-011/015) → WCW-018 Supabase foundation (auth, schema, RLS) → WCW-005 Czech UI.
WCW-016 founder setup → first approved release → device checks (WCW-011/015) → WCW-018 Supabase foundation (auth, schema, RLS) → WCW-005 Czech UI.

## Proposed (not yet approved)
- WCW-023 MVP scope review: `operations/MVP-SCOPE-REVIEW.md`. If approved, the next step becomes WCW-018/004 (accounts, shared spaces, invites) instead of the legacy audit, and the backlog is reprioritised.
