# Release status — WeCanWhen 0.2.0 (main) — 2026-12-13

## Live
- **https://wecanwhen.app** (Hostinger): still the **v0.0.4 plain-JS demo**, uploaded manually. Not yet connected to GitHub. Leftover folders `demo/` and `wecanwhen-hostinger-demo/` are also public there.
- Vercel preview `wecanwhen.vercel.app`: earlier Next.js build, login-protected, not production.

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
- GitHub settings for the founder: `production` environment approval, branch protection, Actions write permission.
- Hostinger connection to `release`, which replaces the live demo (founder approval).
- Real iPhone/Android verification.

**Not verified:** GitHub Actions has not run on GitHub yet (first push pending). `.htaccess` behaviour on Hostinger is untested until the first release.

## Next
WCW-016 founder setup → first approved release → device checks (WCW-011/015) → WCW-018 Supabase foundation (auth, schema, RLS) → WCW-005 Czech UI.
