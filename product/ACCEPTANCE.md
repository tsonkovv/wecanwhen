# Acceptance and release gates
## Every release (local-first app)
- CI green: lint, unit tests, static build (version-stamped), release guard, typecheck, migration guard, e2e.
- e2e flow passes against the static build served with clean URLs: onboarding, Find time (confirmed + possible), plan, poll → event, shopping, expense → balances → settle, reload persistence, offline launch, installed launch opens `/app`.
- Unknown availability never shown as free; zero-vote poll cannot confirm; ties need explicit choice; confirming twice cannot create two events.
- PWA update path (e2e): a new release is offered in the app, applied on tap, keeps on-device data byte-for-byte, removes old caches, works offline afterwards; same for a rollback. Service-worker VERSION is stamped from the build content (no manual bump). Manifest `id` and `scope` unchanged.
- First visit (e2e `first-visit.cjs`): a visit to a public page makes the service worker download only the offline page and the files it names, no app page and no analytics file; once the app is opened it is cached and opens offline, and the offline page offers the planner only where it is cached. Analytics files are never requested before a Yes, by the page or the worker (`e2e/posthog.cjs` on the PostHog build).
- Data: schema changes come with a migration and test; database migrations pass `scripts/check-migrations.mjs`.
- No internal docs, source or secrets in `release` (guard). Fictional data only in screenshots and demo.
- After deploy: the Release *live* job is green (version live, smoke test, browser check); https://wecanwhen.app, `/app`, `/manifest.webmanifest` load over HTTPS; install and offline launch checked on a real iPhone (Safari) and Android (Chrome); service worker update prompt appears on the next release.

## Commercial gate
Repository and contract audit; legacy migration rehearsal/restore; Auth/RLS and negative tenant tests; invitation races/role escalation/guest expiry; timezone/DST/overnight; idempotent optimistic sync and revoke; exact expense rounding; Stripe signature/replay/reorder, trial/cancel/refund/expiry/downgrade; real-device installation/checkout/notifications, privacy/legal/merchant setup, accessibility, backups/rollback and founder authorization. No production-ready claim until verified.
