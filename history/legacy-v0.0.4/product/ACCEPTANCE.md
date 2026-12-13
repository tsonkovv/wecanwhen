# Acceptance and release gates
## Local demo
- Sample Home/Friends switching and local list/event isolation; explicitly not tenant security.
- Find time: at least two participants, valid date range, known empty vs unknown vs confirmed; no candidate from incomplete data; candidate plan keeps times and selected participants. Two different windows create one deterministic sample poll; zero-vote poll cannot confirm; explicit leading choice; duplicate conversion cannot produce duplicate event.
- Existing sample poll survives local-storage shape change; old local source and seed preserved. Check persistence and reset in browser.
- No production endpoints, real account, payment, invitation or private data. Branding consistent; manifest/icon sizes and referenced files checked.
- Physical device/browser install, offline reload, cache updates, Czech/dark, keyboard and layout remain unverified until actual tests recorded.

## Commercial gate
Repository and contract audit; legacy migration rehearsal/restore; Auth/RLS and negative tenant tests; invitation races/role escalation/guest expiry; timezone/DST/overnight; idempotent optimistic sync and revoke; exact expense rounding; Stripe signature/replay/reorder, trial/cancel/refund/expiry/downgrade; real-device installation/checkout/notifications, privacy/legal/merchant setup, accessibility, backups/rollback and founder authorization. No production-ready claim until verified.
