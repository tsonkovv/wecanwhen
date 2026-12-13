# ADR-004 — Next.js static PWA on Hostinger, Supabase EU backend (proposed)
Status: **Proposed**, pending founder approval and the original-repository audit (WCW-001). Date: 2026-12-13. Refines ADR-002 (PWA first, approved), which left framework and host open.

## Context
The founder hosts the product at https://wecanwhen.app on Hostinger (Apache, static/PHP site). The founder kit (`docs/founder-kit/`) is now available and governs scope. The original Czech household repository is still not available.

## Decision
- **App:** Next.js 16 (App Router, React 19, TypeScript), exported as static files (`output: "export"`). Every route is prerendered; there is no server at request time.
- **Hosting:** Hostinger serves the `release` branch (see ADR-005). Headers, clean URLs and cache rules are in `public/.htaccess`. A Vercel project (`wecanwhen`, preview only, login-protected) exists from earlier testing and is not the production host.
- **Data now:** local-first, on-device (`src/lib/store.ts`). No private data in HTML or in the service-worker cache.
- **Backend next:** Supabase project `wecanwhen` (EU, Frankfurt) for Auth, Postgres with RLS, Realtime and Storage, called directly from the client with the public anon key plus RLS. Server-only work (Stripe Checkout sessions, webhooks, invite claims) goes to Supabase Edge Functions, because a static Hostinger site has no server. Service-role keys never ship to the client or the repo.
- **Billing (later):** Stripe Checkout/Billing via Edge Functions with verified webhooks, per ADR-002.

## Consequences
- Upside: no server to run, cheap and fast; fits Hostinger static hosting; fully offline-capable shell.
- Downside: no Next.js server features (route handlers, middleware, headers in config, ISR). Anything server-side must be an Edge Function.
- If WCW-001 shows the original app's stack is viable, this ADR is revisited before Phase 1 data work.
