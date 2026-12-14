# Decision log (single source)
Founder approves anything marked Proposed. Historical kit IDs (D0xx) are kept in brackets.

| ID | Decision | Status | Owner |
|---|---|---|---|
| WCW-D01 | Preserve original household stack and data pending audit | Founder directive | Founder |
| WCW-D02 | PWA first; Stripe Checkout/Billing; native later [D006] | Founder approved | Founder |
| WCW-D03 | WeCanWhen name, "Make time for your people", availability-first; trademark clearance still required [D001] | Founder directive | Founder |
| WCW-D04 | Canonical overlapping-tile check mark from `docs/founder-kit/design/` [D007]. Supersedes the provisional mark: the brand guide is now available. | Proposed → kit-aligned | Founder |
| WCW-D05 | Hostinger hosts wecanwhen.app | Founder directive | Founder |
| WCW-D06 | Local-first on-device data until the backend lands | Engineering | Claude |
| WCW-D07 | Reuse organisational structure from Wear the Save; no product content imported | Engineering | — |
| WCW-D08 | Price, caps, trial, grace, refund: use PRODUCT-CONTRACT hypotheses [D003]; final values unapproved | Proposed | Founder |
| WCW-D09 | Private multi-space product, friends as first adjacent audience [D002] | Proposed | Founder |
| WCW-D10 | Indigo/periwinkle/lime design system, system theme, en/cs [D004] | Proposed | Founder |
| WCW-D11 | Founder legacy entitlement applies to the original household only [D005] | Proposed | Founder |
| WCW-D12 | Head of Social & Community agent [D008] | Proposed | Founder |
| WCW-D13 | Past-due grace 7 days; one annual trial per Stripe customer [D009] | Proposed | CEO → Founder |
| WCW-D14 | Find time "possible" = nobody busy, ≥1 confirmed free, unknown people named; unknown never counts as free [D011] | Proposed | Founder |
| WCW-D15 | Stack: Next.js static export on Hostinger + Supabase EU + Edge Functions (ADR-004) [D010 revised] | Proposed | Founder |
| WCW-D16 | GitHub repository is private (internal docs stay internal) | Founder approved 2026-12-13 | Founder |
| WCW-D17 | Branch model main / feature / generated release; Release action runs only when started by the founder; release guard (ADR-005) | Accepted | Founder directive |
| WCW-D18 | The v0.0.4 plain-JS demo is superseded by the Next.js app (all its demo features exist there); preserved in `history/legacy-v0.0.4/` | Proposed | Founder |
| WCW-D19 | Original household screenshots (real names) are kept out of the repository | Engineering (privacy) | Claude |
| WCW-D20 | Replace the v0.0.4 demo on wecanwhen.app with the `release` build; deployed by archive upload until Hostinger is connected to GitHub | Founder approved and done 2026-12-13 | Founder |
| WCW-D21 | Brand v2 from the founder’s design board: gradient “w + two people” mark, plum app icon (+ white/coral/lime variants), palette plum/lilac/coral/cream/lime/sky on warm off-white, tagline “Find time. Make plans. Do life together.” Supersedes the kit’s overlapping-tile mark and indigo palette (D004/D007/WCW-D04, WCW-D10). Headings: Plus Jakarta Sans until Satoshi files are supplied. | Founder directive 2026-12-13 | Founder |
| WCW-D22 | Pro covers **one shared space the sponsor chooses**, not unlimited spaces (contract model kept; the board’s “Unlimited spaces” is not used) | Founder decided 2026-12-13 | Founder |
| WCW-D23 | Add draft-only marketing, SEO, support and product agents as Claude Code subagents; the marketing agent follows the Social & Community prompt (D12) | Proposed | Founder |
| WCW-D24 | Sign-in by emailed 6-digit code (not magic link), so it works inside the installed iPhone app; accounts optional, local-only use stays available | Engineering | Claude |
| WCW-D25 | Named people without accounts are first-class space members; an invite link attaches an account to that person only when they accept | Engineering (privacy) | Claude |
| WCW-D26 | Take the legacy household audit, migration and parity (WCW-001/003/006) off the launch path → P3; the founder's household keeps its current app until the new one is proven. Revises WCW-D01. See `operations/MVP-SCOPE-REVIEW.md` | Proposed 2026-12-13 | Founder |
| WCW-D27 | Sync at launch keeps the persisted offline outbox built in WCW-009 (edits made offline wait on the device and upload when back online, last write wins per row) plus refetch on focus, realtime and an offline/pending status. No IndexedDB layer (localStorage stays). Amends the original online-only proposal | Approved 2026-12-14 | Founder |
| WCW-D28 | Guest RSVP/vote links without an account → P3; invitees join by signing in with an emailed code (WCW-D24) | Proposed 2026-12-13 | Founder |
| WCW-D29 | Czech UI → P3, unless the first beta cohort needs it (founder to answer) | Proposed 2026-12-13 | Founder |
| WCW-D30 | Spend for launch safety: database backups (Supabase paid plan or nightly pg_dump) and a Hostinger mailbox as Supabase Auth SMTP | Proposed 2026-12-13 | Founder |
| WCW-D31 | Payment scope: EUR + CZK only; Stripe Payment Links + hosted Customer Portal; one webhook Edge Function; no trial at launch; one Pro benefit (25 members + recurring shift patterns). Amends WCW-D08/D13 | Proposed 2026-12-13 | Founder |
| WCW-D32 | Scope freeze: no new modules, brand or design changes until 10 weekly active two-person spaces exist, unless a usability problem blocks launch | Proposed 2026-12-13 | Founder |
| WCW-D33 | Account deletion (WCW-013): refused while you own a shared space that other account-holders use, so hand it over (`transfer_ownership`) or delete the space first. In others' spaces you remain as "Former member" with no name or account, so shared expense balances stay correct. Spaces only you used are deleted. Reversible: can later switch to auto-transfer. | Proposed 2026-12-13 | Founder |
| WCW-D34 | Pro prices approved: €4.99 / 99 CZK monthly, €39.99 / 799 CZK yearly, one subscription per selected shared space, all its members benefit. EUR and CZK only at launch (US/UK later). Free stays free. | Founder brief 2026-12-13 | Founder |
| WCW-D35 | Billing v1 = Stripe hosted Checkout + Billing + Customer Portal via Supabase Edge Functions (no custom payment forms or billing dashboard). Only built features are paywalled: today that is 25 people per space. Full refund = Pro ends and subscription is cancelled; past_due grace 7 days from first failure (D13); no trial until the founder approves D13; one sponsored space per person at launch. | Engineering (WCW-010); trial/grace/refund rules need founder sign-off | Claude → Founder |
| WCW-D36 | Headings use Figtree (OFL) as the Satoshi stand-in instead of Plus Jakarta Sans (visible gap before periods); UI uses one in-house line-icon set and no emoji | Engineering (design) | Claude |
| WCW-D37 | Continuous delivery (WCW-021): versions from tags (patch by default, never overwritten); Release re-runs lint, tests, build, guard, typecheck, migration guard and e2e; private GitHub Release with notes and site archive; owner-only Rollback workflow (forward commit on `release`); post-deploy smoke + browser check; production monitor every 6 h opening a `production-alert` issue | Proposed | Founder |
| WCW-D38 | Automatic deploys: connect Hostinger's GitHub integration (restricted to this repository) and deploy branch `release` as a static site on every push; archive upload stays the fallback. Hosted previews (password-protected Hostinger subdomain) only if the founder wants them; PR previews are private CI artifacts meanwhile | Proposed | Founder |
| WCW-D39 | Error monitoring without third parties: uncaught client errors stay on the device (copyable report in You), production health via scheduled smoke tests. Any remote error reporter needs a privacy review and founder approval first | Engineering default (privacy) | Claude → Founder |
| WCW-D40 | Data migration safety: on-device schema versioned with additive migrations, backup before migrating, never downgrade; database migrations append-only, expand/contract, RLS on every new table, destructive SQL only with a referenced founder decision (`scripts/check-migrations.mjs`) | Engineering | Claude |
| WCW-D41 | Pre-launch content uses three status labels (Early preview · works on one phone today / Beta · invited testers only / Concept preview · in development) tied to RELEASE-STATUS.md; CTAs move A (follow) → B (early preview link) → W (waitlist) only on founder approval; referral = invite as units, no queue-jumping or prizes | Proposed | Founder |
| WCW-D42 | Planner UI is built on Meta's Astryx design system (`@astryxdesign/core`, MIT, React 19), pinned exactly at 0.7.24, with a WeCanWhen brand theme in `src/themes/wecanwhen` (brand v2 colours light/dark, Figtree/Inter, 36/44/48 px controls for touch, expressive motion). Older app CSS sits in a lower cascade layer so it never overrides Astryx. Cost: planner first load 210 KB → 519 KB gzip (cached by the service worker after the first visit). | Founder request 2026-12-14; engineering | Founder |
| WCW-D45 | Removing a person from a space (QA-08, #22): refused while they owe or are owed money, and while they appear in any cost or recorded payment, because the balances would point at nobody and the database's foreign keys reject it. Settle up and delete those records first. Ids left from earlier removals show as "Former member". Recording a payment asks for confirmation; recorded payments are listed and can be deleted with undo. Reversible: a soft "former member" that keeps the name can replace the block later (needs a migration). | Engineering (data integrity) | Claude |
