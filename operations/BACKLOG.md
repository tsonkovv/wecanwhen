# Working backlog (single source)
Status: ✅ done · 🟡 partial · ⬜ not started · ⛔ blocked · 🔒 needs founder approval. Owner: who is doing it (Claude / ChatGPT / Founder). Claim an item by opening or assigning its GitHub issue.

| ID | P | Item | Acceptance | Status | Owner | Depends |
|---|---|---|---|---|---|---|
| WCW-001 | P0 | Original repository and contract audit | Stack, schema, auth, legacy feature map, migration plan | ⛔ original repo not provided; contract ✅ in `docs/founder-kit` | Founder → Claude | Repo access |
| WCW-002 | P0 | Reproducible build and CI | `npm ci`, lint, tests, static build and release guard in GitHub Actions on every PR | ✅ CI green on GitHub | Claude | — |
| WCW-003 | P0 | Non-destructive migration dry run | Counts reconciled, rollback | ⛔ | Claude | 001 |
| WCW-004 | P0 | Auth, spaces, memberships, RLS, invites, caps | Supabase schema v1 with RLS on every tenant table; negative cross-space tests; invite claim in one transaction | ✅ schema + RLS + RPCs applied; 26/26 isolation tests pass · ⬜ invite UI | Claude | — |
| WCW-005 | P1 | Brand, bilingual UI, themes | Brand v2 (mark, icons, palette, fonts, landing redesign) ✅, light/dark/system ✅, founder photos ⬜, Satoshi font files ⬜, **Czech UI** ⬜ | 🟡 | Claude | Photos, fonts |
| WCW-006 | P1 | Preserve legacy household modules | Feature parity list from WCW-001 | ⛔ | Claude | 001 |
| WCW-007 | P1 | Find time → plan / poll | Opt-in free/busy, unknown ≠ free, overnight, min duration, plan or poll from windows | ✅ local · ⬜ server-side and DST fixtures | Claude | 004 |
| WCW-008 | P1 | Expense ledger | Integer minor units, exact splits, balances, recorded settlements | ✅ local · ⬜ authorization | Claude | 004 |
| WCW-009 | P1 | Sync, offline queue, guest links | Per-account IndexedDB, idempotent mutation queue, scoped expiring guest RSVP/vote links | ⬜ | Claude | 004 |
| WCW-010 | P2 | Stripe test mode | Edge Functions: checkout, signed webhooks, reconciliation, portal, lifecycle tests | 🟡 built + tested locally (21 lifecycle tests on Postgres) · 🔒 Stripe test account, applying migration, deploying functions · ⬜ purchase UI needs sign-in (018) | Claude | 004, 018, founder |
| WCW-011 | P1 | PWA install and offline | Manifest ✅, icons ✅, shell offline ✅ (emulated) · real iPhone/Android ⬜ | 🟡 | Founder (devices) + QA | First release |
| WCW-012 | P1 | Web Push | Opt-in, generic payloads, revoke | ⬜ | — | 004 |
| WCW-013 | P0 | Launch gates | Privacy, security, accessibility, backup/restore; **account export + deletion** | 🟡 export/transfer/delete RPCs + 19 SQL tests in PR (migration not applied) · ⬜ UI on /app/you · ⬜ accessibility, backups | Claude | 004 |
| WCW-014 | P1 | Privacy-safe metrics | Aggregate activation/retention per METRICS.md | ⬜ | ChatGPT (CEO) + Claude | 004 |
| WCW-015 | P1 | Browser and device verification | Screens at 320/390/480/768/1280, light/dark | 🟡 automated Chromium e2e (21 checks) + screenshots ✅ · real devices ⬜ | Claude + Founder | — |
| WCW-016 | P0 | GitHub → Hostinger release workflow | CI, founder-approved Release action, `release` branch, release guard, `.htaccess`, runbook | ✅ repo private, CI green, v0.2.0 on `release` and deployed to wecanwhen.app (archive) · ⬜ live check · optional Hostinger↔GitHub auto-deploy | Claude → Founder | D16 |
| WCW-017 | P1 | Landing page | Public marketing page with interactive demo, install guidance, honest pricing | ✅ | Claude | — |
| WCW-018 | P1 | Supabase backend foundation | Migrations in repo, RLS policies, typed client, auth UI, local→cloud import of on-device data | 🟡 database done (migrations, RLS, 26/26 tests, PR #11) · sign-in client PR #10 · ⬜ sync, invite UI, typed client | Claude | Founder: email template + SMTP |
| WCW-019 | P2 | Tie handling in polls | Explicit organiser choice when options tie (from v0.0.4); zero votes cannot confirm | ✅ each tied leader gets its own Confirm; 0 votes cannot confirm | Claude | — |
| WCW-020 | P2 | Draft-only helper agents: marketing, SEO, support, product | Four definitions in `.claude/agents/`; no publish or send tools; founder review and a first trial | 🟡 written, not yet tried | Claude | D21 |
| WCW-021 | P0 | Continuous delivery | CI with e2e + previews; versioned, founder-started releases with notes; rollback workflow; stamped service-worker updates without reinstall; data-migration guards; post-deploy smoke tests; production monitor; on-device error log | 🟡 built and tested locally · ⬜ first run on GitHub · 🔒 Hostinger GitHub auto-deploy (D38) | Claude → Founder | D37–D40 |
| WCW-022 | P1 | Visual polish (landing + app) | No emoji in UI (one line-icon set), Figtree headings (clean punctuation), product illustrations instead of empty photo slots, mobile hero/sections tightened, dark-mode contrast fixed | ✅ PR open | Claude | — |
| WCW-023 | P0 | MVP scope review | Every remaining requirement classified P0–P4 with the simplest acceptable implementation, critical path and parallel tracks; proposals WCW-D26…D32 | 🔒 proposed, awaiting founder approval (`operations/MVP-SCOPE-REVIEW.md`) | Claude → Founder | — |
| WCW-024 | P1 | Pre-launch social campaign (Brand v2) | Approval pack in `docs/drafts/marketing/prelaunch-campaign/`: profiles, 14-day calendar, 10 video scripts, 5 rendered carousels, 3 pinned posts, waitlist, beta, referral, community, tracker | 🟡 drafted · 🔒 founder approval (D1–D13 in pack README) | Claude → Founder | Clearance, handles |
| WCW-024a | P1 | Waitlist with double opt-in | Spec in `06-waitlist-campaign.md`: Supabase table + Edge Functions, consent version, rate limit, unsubscribe; verified on real phones | ⬜ 🔒 email provider + consent text | Claude (dev) → Founder | 018 |
| WCW-025 | P2 | Motion and UX polish | One motion system (timing ≤ 320 ms, ease-out/spring, interruptible transitions), press feedback, list stagger, page and shared-element transitions (tab pill, space badge), origin-aware sheets, onboarding progress, plan-confirmed celebration, tabular numbers, balanced headings, 40 px+ targets, reduced motion respected; `e2e/motion.cjs` | ✅ local e2e 11/11 · real devices ⬜ | Claude | — |
