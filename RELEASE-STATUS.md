# Release status — WeCanWhen 0.3.1 — 2026-12-13

## Live
- **https://wecanwhen.app** (Hostinger): still the **v0.0.4 plain-JS demo**, uploaded manually. Not yet connected to GitHub. Leftover folders `demo/` and `wecanwhen-hostinger-demo/` are also public there.
- Vercel preview `wecanwhen.vercel.app`: earlier Next.js build, login-protected, not production.

## Live now
- **https://wecanwhen.app serves the GitHub `release` build** (0.3.x, brand v2). Checked from the agent container: `/`, `/app`, `/app/find-time`, manifest, brand files and icons return 200; unknown paths 404; `.htaccess` 403; title "WeCanWhen · Find time. Make plans. Do life together."
- The site did not load at first because Hostinger's CDN had no certificate yet for the new domain. The CDN was turned off (DNS now points straight at the server, which has a valid certificate). Turn it back on in hPanel later, once its certificate is issued.
- 0.3.1 bumps the service-worker cache (v4) so phones that opened 0.2.0 pick up the new icons.

## GitHub
- Repository is **private** (WCW-D16). `main` pushed; **CI passed on GitHub** (run 49131291675).
- **Release 0.2.0 published** to the `release` branch, tag `v0.2.0` (run 49131463280, started on the founder's instruction). The published tree holds only the built site, 98 files, 1.4 MB; the release guard passed on it.
- **Deployed to wecanwhen.app (2026-12-13 16:06 UTC):** the exact `release` v0.2.0 tree was zipped, uploaded to Hostinger and deployed with *Deploy static site archive* (job succeeded). Server listing afterwards: only release files (including `.htaccess`, `sw.js`, `RELEASE.txt`). The v0.0.4 files, `demo/` and `wecanwhen-hostinger-demo/` are gone; their source is preserved in `history/legacy-v0.0.4/`.
- **Live check pending:** the agent container could not complete a TLS handshake to wecanwhen.app through its network proxy, so pages, headers and `.htaccess` rules are not yet verified from here. Founder phone check requested.
- Hostinger is still not connected to GitHub, so deploys are agent uploads of the `release` tree, not auto-deploy.

## On main (this version)
**Built and tested**
- Landing page (`/`) with interactive overlap demo, how it works, features, privacy, pricing (Pro "coming later", not purchasable), install guide, FAQ.
- Planner (`/app`): onboarding or demo data; spaces with Free caps (2 owned shared spaces, 8 people); Find time (rolling 7 days, tap free/busy with presets incl. night shifts, confirmed vs possible windows, unknown never free); plan from a window; date polls with voting and confirm-to-event (ties need an explicit choice); calendar; tasks; shopping (bulk, quantities); notes; expenses with exact splits, balances, settle-up; theme; backup export/restore; delete all.
- Installed PWA opens `/app`; the app shell works offline; the service worker removes the v0.0.4 demo caches.
- Static export for Hostinger with `.htaccess` (headers, clean URLs, 404).
- Release workflow: CI, founder-approved Release action → `release` branch, release guard.
- Evidence: 16 unit tests pass; lint 0 errors; static build passes; release guard passes on the build and catches planted leaks; 21-step Chromium e2e (iPhone 13 emulation) passes against the static export served with clean URLs, including offline launch and simulated home-screen launch. Publish step tested against a local Git remote (first release, follow-up release, tags).

**Sample or local only:** all data stays on the device. People in a space are names, not accounts. No sync, invites, guest links, Czech UI, push, or billing.

**Blocked**
- Original household repository (WCW-001).
- Optional: connect GitHub in Hostinger hPanel for automatic deploys from `release`. Until then the agent uploads each approved release.
- Real iPhone/Android verification.

**Not verified:** `.htaccess` behaviour on Hostinger, and real-device install, until the release is live.

## In review: WCW-018 slice 2, account sign-in (branch `feat/wcw-018-auth-client`)
**Built and tested:** Supabase client (`src/lib/cloud/`) that is **off unless** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set at build time; refuses secret and service keys; the library is lazy-loaded only when on. "Account (early access)" on the You page: sign in or sign up with a one-time **email code** (no password; codes instead of links because links open outside the installed PWA on iOS); sign out on this device. Signing in does not upload or change on-device data. Evidence: 6 new unit tests (22 total pass); new 9-step browser e2e `e2e/account.cjs` against a cloud-configured build with Supabase Auth intercepted (code request, wrong code, sign-in, reload, sign-out); existing 21-step e2e passes with cloud off; release guard passes; read-only check on the live project: `anon` has no privileges on any public table and RLS is on for all 15 tables.
**Not tested:** real email delivery and a real sign-in against the live project (this container cannot reach supabase.co over HTTPS).
**Blocked on founder:** Supabase email template must include the code (`{{ .Token }}`); custom SMTP for production sending volume; build variables for the Release action.
**Schema:** core schema v1 (`core_schema`) was applied to the Supabase project from a parallel session (WCW-018 slice 1); its migration file and RLS tests are expected in that session's PR, not this one.

## Internal tooling (not part of the public site)
- WCW-020: draft-only marketing, SEO, support and product agents added in `.claude/agents/`. Not yet tried in a session.

## In review: multi-device sync and invites (WCW-009, branch feat/wcw-009-sync, stacked on #10)
- **Built:** signed-in devices keep working offline; every change goes into a saved outbox and uploads in order when online; devices then pull every space they belong to; realtime changes from other members trigger a refresh. First sign-in uploads what was made on the device (personal space merged). Owners create one-time 7-day invite links (whole space, or to take over a named person and their history); `/app/join#t=…` signs in and joins on a fresh phone. Sign-out removes synced data from the device unless uploads are pending.
- **Database (applied to the EU project):** `supabase/migrations/20261213200000_sync_support.sql`: realtime publication for content tables; `save_expense` RPC (expense + shares in one transaction, idempotent).
- **Tested:** 21 new unit tests (mapping, diff, outbox, merge); migration + RLS checks in a rolled-back transaction on the live project (outsider sees/writes nothing, bad split rejected, invite single-use). Real-project two-device e2e (`e2e/sync.cjs`): first run passed offline-first use, sign-in sync, import of spaces and items; it found a bug (named people skipped on import), now fixed; full re-run pending.
- **Needs before release:** founder sets `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the release build; Supabase Auth site URL + email code template; CSP in #14 must allow https/wss to the project host.

## Next
WCW-016 founder setup → first approved release → device checks (WCW-011/015) → WCW-018 Supabase foundation (auth, schema, RLS) → WCW-005 Czech UI.
