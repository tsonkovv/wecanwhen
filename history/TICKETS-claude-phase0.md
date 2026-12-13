# Prioritized tickets — developer track
Status key: ✅ done in this scaffold · 🟡 partial · ⬜ not started · ⛔ blocked

| ID | P | Ticket | Acceptance criteria | Status |
|---|---|---|---|---|
| T01 | P0 | Attach original household repo and audit | Stack, schema, auth, hosting and tests documented. Migration dry-run plan. ADR-001 confirmed or replaced. | ⛔ needs repo access |
| T02 | P0 | PWA foundation | Manifest (id, scope, start_url, standalone, 192/512/maskable, apple-touch). SW caches static only. Offline fallback. Update-and-reload prompt. Safe areas. | ✅ local · ⬜ real iOS/Android devices |
| T03 | P0 | Design tokens and app shell | Light/dark/system. Today/Calendar/Add/Spaces/You bottom nav, sidebar ≥900px. 44px targets. Focus rings. Reduced motion. | ✅ · ⬜ formal WCAG audit |
| T04 | P0 | Availability domain | Confirmed overlap only when all are free. Unknown ≠ free. Overnight intervals. Min duration. | ✅ unit-tested · ⬜ DST fixtures, buffers |
| T05 | P0 | Money domain | Integer minor units. Exact equal/weighted/custom splits. Balances. Settlement suggestions. | ✅ unit-tested |
| T06 | P0 | Entitlement policy | Owned-space cap 2. Member caps 8/25 incl. pending invites. Subscription state machine. Expiry never blocks read/export/delete/core. | ✅ unit-tested · ⬜ server enforcement |
| T07 | P0 | Supabase schema v1 + RLS | profiles, spaces, memberships, invitations, events, availability, lists, tasks. RLS on all. Cross-space tests fail closed. | ⬜ needs founder Supabase project (EU) |
| T08 | P0 | Auth + invite links | Sign up/in, verify, recover. Hashed single-use invite tokens. Deep link survives auth. Seat reservation in a transaction. | ⬜ |
| T09 | P1 | Czech localisation | All UI strings in catalogs. cs/en switch in You. Czech plurals and date formats. | ⬜ |
| T10 | P1 | Household core (parity with original) | Shopping, tasks, notes, daily photo, shift timeline, with the original feature list from T01. | ⛔ T01 |
| T11 | P1 | Calendar views | Day/week/month/list. Source labels. Free/busy only across members. | ✅ local (week strip + agenda) · ⬜ month view |
| T12 | P1 | Find time → plan/poll | Range, members, min duration. Create plan or poll from a window. | ✅ local |
| T13 | P1 | Friends: events, RSVP, polls, guest links | Guest vote without an account. Expiring scoped token. Confirm a poll into an event exactly once. | ✅ local polls/confirm · ⬜ guest links (needs backend) |
| T14 | P1 | Expense ledger UI | Add expense, split editor, balances, record settlement. | ✅ local |
| T15 | P2 | Stripe test mode | Checkout via server with allowlisted prices. Signed webhooks. Reconciliation. Portal. Full lifecycle tests. | ⬜ founder approval + Stripe test account |
| T16 | P2 | Web Push | VAPID. Opt-in after context. Quiet hours. No private titles on the lock screen. | ⬜ |
| T17 | P2 | CI | typecheck, lint, unit, Playwright e2e on every PR. Preview deploys. | ⬜ |
