# Proposed backlog (not the founder's BACKLOG.md)

| ID | Priority | Scope | Acceptance |
|---|---|---|---|
| FS-001 | P0 | Audit repository, contract, legacy modules | Stack/auth/schema/deploy/test inventory, founder confirms scope |
| FS-002 | P0 | Local build and CI | Clean reproducible build with fictional data |
| FS-003 | P0 | Migration dry run | Record reconciliation, rollback, no leakage |
| FS-004 | P0 | Auth and spaces | Independent identity; active membership checks |
| FS-005 | P0 | Tenant authorization | API/RLS/storage/realtime negative tests |
| FS-006 | P0 | Invitations and caps | Transactional claim, revoke, expiry, race tests |
| FS-007 | P1 | UI tokens and localization | Both themes, Czech/English, safe area and accessibility |
| FS-008 | P1 | Legacy module preservation | Regression inventory passes |
| FS-009 | P1 | Calendar and availability | DST, overnight, unknown stays unknown |
| FS-010 | P1 | Friends | RSVP, scoped polls, tie and idempotent conversion |
| FS-011 | P1 | Expenses | Exact currency allocations, external settlement records |
| FS-012 | P1 | Offline | Version conflict, revocation, reconnect, retry |
| FS-013 | P1 | Guests | Expiring narrowly scoped links; abuse controls |
| FS-014 | P2 | Paid entitlements | Sandbox lifecycle, scope, downgrade, restore |
| FS-015 | P2 | Beta | Device, store, security, accessibility, privacy, rollback |

Dependencies: FS-001 first. Pricing and caps require contract. No production work approved.

## ADR-002 amendments (PWA-first)
FS-002: include HTTPS staging, service-worker update lifecycle and public/auth route boundary.
FS-007: mobile web, standalone, safe areas, browser fallback, install guidance.
FS-012: per-account offline data, bounded cache, logout purge, foreground/reconnect sync.
FS-014: Stripe sandbox Checkout/Billing/portal, signature, idempotency, reorder, cancellation, refund, trial, downgrade and provider-independent grant tests.
FS-015: replace store gates with iOS/Android installed PWA + browser, checkout handoff, push and offline tests.
FS-016 P1: manifest, icons, app shell and offline navigation; acceptance real installed devices, cache upgrades.
FS-017 P1: opt-in web push; subscription revocation, generic payloads and permission-checked deep links.
FS-018 P1: approved domain, public site, terms/privacy, subscription disclosure, merchant/tax setup and support.
FS-019 P1: aggregate activation/retention/conversion/churn analytics, no content payloads.
Native implementation deferred; no store submissions in launch scope.
