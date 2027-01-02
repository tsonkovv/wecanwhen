# WeCanWhen

*Make time for your people.* A private shared planner for couples, households and friends: find the time everyone is actually free, turn it into plans, and run the shared stuff (shopping, tasks, polls, costs).

WeCanWhen is a development name pending trademark clearance. Live site: https://wecanwhen.app (served from the `release` branch).

> Agents and contributors: start with **[CLAUDE.md](CLAUDE.md)**.

## Run
Node.js 22+.
```bash
npm ci
npm run dev                 # http://localhost:3000  (/ = landing, /app = planner)
npm test                    # unit tests (Vitest)
npm run lint
npm run build:release       # static export to out/, with the features visitors have (scripts/lib/shipped.mjs) + version stamp + public-release guard
npm run typecheck           # after a build (uses generated route types)
npm run verify              # all of the above + migration guard (what CI runs first)
npx playwright install chromium   # once
npm run e2e                 # core journey + PWA update/rollback + light/dark contrast against out/ (all in a row: about 25 minutes)
npm run serve:out           # serve out/ like Hostinger at http://localhost:3000
npm run smoke -- https://wecanwhen.app   # post-deploy smoke test
```
Cloud accounts (optional, off by default): set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable key only, never a secret key) in `.env.local` or the build environment. Without them the app is local-only. Account e2e: build with `NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co` and any key, serve `out/`, then `BASE_URL=… node e2e/account.cjs` (and `e2e/signup.cjs`, `e2e/join.cjs`, `e2e/privacy.cjs`). Two-phone sync and partner invites: `npm run e2e:sync:local` (needs Docker; starts a local Supabase stack with every migration, never touches the live project).

On GitHub these suites run in four parts side by side, plus one each for the accounts build, the betas, and Pro with PostHog (`.github/workflows/browser-tests.yml`, for pull requests and releases alike, WCW-232 and WCW-270). `E2E_PART=2/4 npm run e2e` runs the second part here, `node scripts/e2e.mjs --list` names the suites of a part without running them. A new suite needs nothing but its line in `scripts/e2e.mjs`: it goes to the part with the least to do. Each suite prints its seconds; when the parts drift apart, bring the numbers in `scripts/lib/parts.mjs` up to date.

A suite that is red only on GitHub: CI runs the Chromium that Playwright downloads for the version in `package.json`, which can be older than yours, so run that one first. In it a full-page picture, or one of an element taller than the screen, ends phone emulation until the next page load: a suite takes those last. CI also sets `SCREENSHOT_DIR`; set it too when you compare.

Database tests: `npm run test:db` (needs PostgreSQL installed locally).

Releases, rollbacks and monitoring: [engineering/RELEASE-WORKFLOW.md](engineering/RELEASE-WORKFLOW.md).

## Layout
| Path | Contents |
|---|---|
| `src/app/page.tsx` | Public landing page |
| `src/app/app/*` | The planner (Today, Calendar, Find time, Add, Spaces, You, Install, Pro) |
| `src/lib/domain/` | Availability intersection, money splits, entitlements (tested) |
| `src/lib/store.ts` | On-device data store (localStorage) |
| `public/sw.js`, `public/.htaccess` | Service worker; Apache headers and clean URLs |
| `scripts/` | Release guard, version stamp, versions/notes, migration guard, smoke tests, static server |
| `.github/workflows/` | `ci.yml` (every PR), `browser-tests.yml` (the browser tests of `ci.yml` and `release.yml`), `two-phones.yml` (PRs that touch the sync), `release.yml` and `rollback.yml` (founder-only), `production-monitor.yml` (every 6 h) |
| `docs/founder-kit/` | Product contract, brand guide, agent briefs, design boards |
| `docs/architecture/` | ADRs and the Phase 0 audit |
| `operations/` | Backlog and decision log |
| `product/`, `engineering/` | Acceptance gates; release runbook |
| `history/legacy-v0.0.4/` | Previous plain-JS demo workspace, preserved unchanged |
| `RELEASE-STATUS.md` | What is built, tested, mocked, blocked |
