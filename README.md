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
npm run build:release       # static export to out/ + public-release guard
npm run typecheck           # after a build (uses generated route types)
```
Cloud accounts (optional, off by default): set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable key only, never a secret key) in `.env.local` or the build environment. Without them the app is local-only. Account e2e: build with `NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co` and any key, serve `out/`, then `BASE_URL=… node e2e/account.cjs`.

End-to-end flow (Chromium/Playwright): serve `out/` with clean URLs (e.g. `npx serve out`), then `BASE_URL=http://localhost:3000 npm run e2e`.

## Layout
| Path | Contents |
|---|---|
| `src/app/page.tsx` | Public landing page |
| `src/app/app/*` | The planner (Today, Calendar, Find time, Add, Spaces, You, Install, Pro) |
| `src/lib/domain/` | Availability intersection, money splits, entitlements (tested) |
| `src/lib/store.ts` | On-device data store (localStorage) |
| `public/sw.js`, `public/.htaccess` | Service worker; Apache headers and clean URLs |
| `scripts/check-release.mjs` | Blocks internal files/secrets from the public build |
| `.github/workflows/` | `ci.yml` (every PR), `release.yml` (founder-approved publish to `release`) |
| `docs/founder-kit/` | Product contract, brand guide, agent briefs, design boards |
| `docs/architecture/` | ADRs and the Phase 0 audit |
| `operations/` | Backlog and decision log |
| `product/`, `engineering/` | Acceptance gates; release runbook |
| `history/legacy-v0.0.4/` | Previous plain-JS demo workspace, preserved unchanged |
| `RELEASE-STATUS.md` | What is built, tested, mocked, blocked |
