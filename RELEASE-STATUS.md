# Release status — WeCanWhen 0.3.1 live · integration of all open PRs — 2026-12-13

## Live
- **https://wecanwhen.app serves the GitHub `release` build 0.3.1** (brand v2, service-worker cache v4). Verified 2026-12-13 18:20 UTC by reading `public_html/RELEASE.txt` on Hostinger ("WeCanWhen 0.3.1, Built from main@56e07d0"). Earlier checks: `/`, `/app`, `/app/find-time`, manifest, brand files and icons return 200; unknown paths 404; `.htaccess` 403.
- Hostinger: SSL active, HTTPS redirect on, CDN off (turn back on in hPanel once its certificate is issued), server cache off. **No Git auto-deployment**: every deploy so far was an archive upload of the `release` tree.
- The old v0.0.4 demo is gone from the server; its source is in `history/legacy-v0.0.4/`.
- Vercel: not used.

## GitHub
- Releases so far: v0.2.0, v0.3.0, v0.3.1 on `release`, each started by the founder.
- **Release 0.3.2 (2026-12-14 00:34 UTC):** first run of the new Release action. Gate, guard, publish to `release`, tag `v0.3.2` and GitHub Release with the site zip all passed. The *live* job failed: the GitHub runner got `ETIMEDOUT` on `https://wecanwhen.app/version.json` and the smoke script gave up after 13 s instead of waiting. Hostinger has no Git auto-deploy yet, so the server most likely still serves 0.3.1 (not checked from the agent container, which cannot reach the site). Fix: the smoke script now treats network errors as "not live yet" while `--wait` runs, with a 30 s timeout per request.
- **Repository visibility:** WCW-D16 says private. On 2026-12-13 it was made **public** so an agent session could read it; everything in `main` and the open branches (internal docs, decision log, founder kit) is then publicly readable. Switch back to private once agent access is set up through the Claude GitHub App on the owning account.

## On main
**Built and tested:** landing page with interactive overlap demo, pricing and install guide; planner (`/app`) with onboarding or demo data, spaces with Free caps, Find time (confirmed vs possible windows, unknown never free), plans, date polls with tie handling, calendar, tasks, shopping, notes, expenses with exact splits and settle-up, theme, backup export/restore, delete all; installable PWA with offline shell; static export for Hostinger with `.htaccess`; CI and founder-approved Release action with release guard.
**Local only:** all data stays on the device; people in a space are names, not accounts.

## Integration of the open PRs (branch `integration`, not yet on main)
All open branches were merged together in dependency order and checked as one codebase in the agent container (Node 22, PostgreSQL 16, Chromium):
- lint 0 errors (7 warnings); Vitest 69/69 (unit, schema migration, release/migration guard); billing lifecycle 21/21 against Postgres (`npm run test:db`); SQL `rls_test` 26/26 and `account_test` 19/19 with all 5 migrations applied (`scripts/test-db.sh`); release build + stamp + release guard; typecheck; migration guard.
- Browser e2e: core journey 21/21, PWA update/rollback 14/14, account sign-in 9/9 (cloud-configured build, Supabase Auth intercepted).

Collisions found and fixed while integrating:
- **Billing (WCW-010)** carried its own copy of the core schema migrations under other names, so the schema would have been applied twice; its billing migration also reused version `20261213190000` (taken by account privacy). Billing now sits on the shared schema and is `20261213191000_billing.sql`.
- **Two different `scripts/test-db.sh`.** The SQL test runner keeps the name; the Postgres start/stop helper is now `scripts/pg-local.sh`, and both use `supabase/tests/local/supabase_shim.sql`.
- **Sync migration** needs the `supabase_realtime` publication, which the local shim lacked; added.
- **Migration guard** (WCW-021) treated the role name `service_role` as a secret and blocked billing; it now looks for real keys (`sb_secret_…`, JWTs) and passwords, with tests both ways.
- **Duplicate IDs.** Decisions: sign-in keeps D24/D25, scope review D26–D32, account deletion D33; billing → D34/D35, visual polish → D36, continuous delivery → D37–D40, pre-launch campaign → D41. Backlog: the MVP scope review is WCW-023 (WCW-021 is continuous delivery).

### Per feature
- **Account sign-in (WCW-018 slice 2):** Supabase client off unless `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set at build time (Release reads them from repository variables; empty = local-only). Email-code sign-in on You. *Not tested:* real email delivery and sign-in against the live project. *Founder:* email template with `{{ .Token }}`, custom SMTP.
- **Database (WCW-018 slice 1, WCW-013):** core schema with RLS on every table (applied to the live project); account export, ownership transfer and deletion (`20261213190000_account_privacy.sql`, **not applied**). *Founder:* apply the migration, approve WCW-D33.
- **Multi-device sync and invites (WCW-009):** sync engine, outbox, realtime, invite links, `/app/join`, migration `20261213200000_sync_support.sql` (**not applied**). Unit tests pass and the migration applies locally. *Not tested:* `e2e/sync.cjs` needs the real Supabase project and two test users; the branch is marked WIP.
- **Billing (WCW-010):** Stripe Checkout/Portal/webhook Edge Functions, approved EUR/CZK prices (WCW-D34), Pro "not on sale" until `NEXT_PUBLIC_BILLING_ENABLED`. *Fake in tests:* the Stripe HTTP API. *Founder:* Stripe test account, applying the migration, deploying functions, tax/legal review. *Open question:* deleting an account does not cancel that person's Stripe subscription (the database row is unlinked, Stripe keeps billing).
- **Continuous delivery (WCW-021):** versioned releases, rollback workflow, stamped service-worker updates, CI e2e + site preview, production monitor, migration guard. *Not yet run on GitHub.* *Founder:* connect Hostinger to GitHub (WCW-D38), decisions D37–D40.
- **Visual polish (WCW-022):** line-icon set instead of emoji, Figtree headings (WCW-D36), product illustrations.
- **Motion and UX polish (WCW-025, branch `feat/wcw-025-motion`, on top of the integration):** shared timing/easing tokens, press feedback with spring release, staggered list entry, page transitions and shared-element morphs (active tab pill, space badge) via React `<ViewTransition>`, sheets that rise from the bottom edge, onboarding progress bar, a short celebration when a poll or free window becomes a plan, tabular numbers, balanced headings, larger hit areas, OKLCH tints, landscape safe areas; everything off under reduced motion. *Tested:* new `e2e/motion.cjs` 11/11 plus all existing suites. *Not tested:* Safari/iOS rendering of view transitions (browsers without support just swap pages) and the haptic tick (Android only).
- **Astryx redesign (WCW-026, branch `feat/wcw-026-astryx-redesign`, on top of WCW-025):** the planner rebuilt on Meta's Astryx design system with a WeCanWhen theme (WCW-D42). Floating tab bar with a raised Add button; Add is a bottom sheet from any screen and confirms with a toast offering View and Undo, without leaving the page. Swipe rows (tasks, shopping, plans), Undo instead of confirm pop-ups, real dialogs only for irreversible actions, swipeable weeks in Calendar, onboarding with a progress bar, 44–48 px controls. Fixed on the way: unreadable "next shared time" card in dark mode; selections that flipped twice on a mouse click; old global input styles leaking into new fields. *Tested:* verify; e2e core flow 23/23 (incl. Add offline), motion 11/11, update/rollback 14/14, sign-in 9/9; database 45 SQL + 21 billing. *Not yet:* Join, Install, account, Pro offer and diagnostics panels use the older components (themed to match); real iPhone/Android check; first load is larger (519 KB gzip vs 210 KB).
- **UX-laws refinement (WCW-027, issue #31):** the last planner panels on older components now use Astryx. Sign-in is two marked steps with the email code as six boxes on one real input (a pasted "123 456" works), loading on the button, the error beside the code, and an AlertDialog instead of `confirm()` when signing out with changes waiting. Join has a step bar and empty states. Install has an iPhone / Android / Computer switch with numbered steps. Pro offer has plan cards with tabular prices and billing details behind a disclosure, with the auto-renewal sentence kept visible. Diagnostics keeps its tools behind "Troubleshooting". Landing: section menu on phones, a sticky "Start planning" button once the hero scrolls away, press and focus states, 44 px targets, a one-at-a-time FAQ that animates open where supported. *Tested:* verify; e2e core, motion and update suites pass; sign-in 9/9 on a cloud-configured build. Spacing pass: a browser audit of every screen (touch targets, gaps between targets, off-grid spacing) found the landing on a mix of 2 px steps; its margins, paddings and gaps are now on the 4/8 px grid, the demo squares are equal width (they ranged 18–39 px) and 48 px tall, and the pricing toggle, logo link and disclosure triggers reach 44 px. *Not yet:* planner sweep (menus, Add forms), real-phone check.
- **Pre-launch campaign (WCW-024):** draft approval pack in `docs/drafts/marketing/prelaunch-campaign/`; not published, not part of the release build.

**Not verified anywhere:** real iPhone/Android install and update (WCW-011/015); new `.htaccess` rules on Hostinger until the next release.

## Internal tooling (not part of the public site)
- WCW-020: draft-only marketing, SEO, support and product agents in `.claude/agents/`. Not yet tried in a session.

## Proposed (not yet approved)
- WCW-023 MVP scope review: `operations/MVP-SCOPE-REVIEW.md` (decisions D26–D32).

## In review: multi-device sync and invites (WCW-009, branch feat/wcw-009-sync, stacked on #10)
- **Built:** signed-in devices keep working offline; every change goes into a saved outbox and uploads in order when online; devices then pull every space they belong to; realtime changes from other members trigger a refresh. First sign-in uploads what was made on the device (personal space merged). Owners create one-time 7-day invite links (whole space, or to take over a named person and their history); `/app/join#t=…` signs in and joins on a fresh phone. Sign-out removes synced data from the device unless uploads are pending.
- **Database (applied to the EU project):** `supabase/migrations/20261213200000_sync_support.sql`: realtime publication for content tables; `save_expense` RPC (expense + shares in one transaction, idempotent).
- **Tested:** 21 new unit tests (mapping, diff, outbox, merge); migration + RLS checks in a rolled-back transaction on the live project (outsider sees/writes nothing, bad split rejected, invite single-use). Real-project two-device e2e (`e2e/sync.cjs`): first run passed offline-first use, sign-in sync, import of spaces and items; it found a bug (named people skipped on import), now fixed; full re-run pending.
- **Needs before release:** founder sets `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the release build; Supabase Auth site URL + email code template; CSP in #14 must allow https/wss to the project host.

## Next
Merge the open PRs → founder connects Hostinger to GitHub (D38) → release 0.3.2 through the new pipeline → device checks (WCW-011/015) → apply account-privacy and sync migrations → sync e2e against the real project.
