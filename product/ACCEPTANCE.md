# Acceptance and release gates
## Every release (local-first app)
- CI green: lint, unit tests, static build, release guard, typecheck.
- e2e flow passes against the static build served with clean URLs: onboarding, Find time (confirmed + possible), plan, poll → event, shopping, expense → balances → settle, reload persistence, offline launch, installed launch opens `/app`.
- Unknown availability never shown as free; zero-vote poll cannot confirm; ties need explicit choice; confirming twice cannot create two events.
- `public/sw.js` VERSION increased in every release that changes cached files (icons, brand assets, the offline shell).
- No internal docs, source or secrets in `release` (guard). Fictional data only in screenshots and demo.
- After deploy: https://wecanwhen.app, `/app`, `/manifest.webmanifest` load over HTTPS; install and offline launch checked on a real iPhone (Safari) and Android (Chrome); service worker update prompt appears on the next release.

## Commercial gate
Repository and contract audit; legacy migration rehearsal/restore; Auth/RLS and negative tenant tests; invitation races/role escalation/guest expiry; timezone/DST/overnight; idempotent optimistic sync and revoke; exact expense rounding; Stripe signature/replay/reorder, trial/cancel/refund/expiry/downgrade; real-device installation/checkout/notifications, privacy/legal/merchant setup, accessibility, backups/rollback and founder authorization. No production-ready claim until verified.
