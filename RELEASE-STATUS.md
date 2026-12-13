# Release status — WeCanWhen 0.2.0 — 2026-12-13

## Live
- **https://wecanwhen.app** (Hostinger): still the **v0.0.4 plain-JS demo**, uploaded manually. Not yet connected to GitHub. Leftover folders `demo/` and `wecanwhen-hostinger-demo/` are also public there.
- Vercel preview `wecanwhen.vercel.app`: earlier Next.js build, login-protected, not production.

## GitHub
- Repository is **private** (WCW-D16). `main` pushed; **CI passed on GitHub** (run 49131291675).
- **Release 0.2.0 published** to the `release` branch, tag `v0.2.0` (run 49131463280, started on the founder's instruction). The published tree holds only the built site, 98 files, 1.4 MB; the release guard passed on it.
- **Not yet live:** Hostinger is not connected to GitHub (no Git installation on the account), so wecanwhen.app still serves v0.0.4. The archive-upload fallback is blocked from the agent container (Hostinger file server not reachable).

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
- Founder: connect GitHub in Hostinger hPanel (one time). Then the agent connects wecanwhen.app to `release` (replacement of the v0.0.4 demo approved, WCW-D20).
- Real iPhone/Android verification.

**Not verified:** `.htaccess` behaviour on Hostinger, and real-device install, until the release is live.

## Next
WCW-016 founder setup → first approved release → device checks (WCW-011/015) → WCW-018 Supabase foundation (auth, schema, RLS) → WCW-005 Czech UI.
