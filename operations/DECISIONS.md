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
| WCW-D21 | Brand v2 from the founder’s design board: gradient “w + two people” mark, plum app icon (+ white/coral/lime variants), palette plum/lilac/coral/cream/lime/sky on warm off-white, tagline “Find time. Make plans. Do life together.” Supersedes the kit’s overlapping-tile mark and indigo palette (D004/D007/WCW-D04, WCW-D10). Headings: Plus Jakarta Sans until Satoshi files are supplied. | Founder directive 2026-12-13 | Founder |
| WCW-D22 | Pro covers **one shared space the sponsor chooses**, not unlimited spaces (contract model kept; the board’s “Unlimited spaces” is not used) | Founder decided 2026-12-13 | Founder |
| WCW-D20 | Replace the v0.0.4 demo on wecanwhen.app with the `release` build; deployed by archive upload until Hostinger is connected to GitHub | Founder approved and done 2026-12-13 | Founder |
| WCW-D18 | The v0.0.4 plain-JS demo is superseded by the Next.js app (all its demo features exist there); preserved in `history/legacy-v0.0.4/` | Proposed | Founder |
| WCW-D19 | Original household screenshots (real names) are kept out of the repository | Engineering (privacy) | Claude |
| WCW-D23 | Add draft-only marketing, SEO, support and product agents as Claude Code subagents; the marketing agent follows the Social & Community prompt (D12) | Proposed | Founder |
| WCW-D24 | Take the legacy household audit, migration and parity (WCW-001/003/006) off the launch path → P3; the founder's household keeps its current app until the new one is proven. Revises WCW-D01. See `operations/MVP-SCOPE-REVIEW.md` | Proposed 2026-12-13 | Founder |
| WCW-D25 | Online-first sync at launch: read/write through Supabase, refetch on focus, offline banner; no offline write queue or IndexedDB layer (→ P3) | Proposed 2026-12-13 | Founder |
| WCW-D26 | Guest RSVP/vote links without an account → P3; invitees join with an email magic link | Proposed 2026-12-13 | Founder |
| WCW-D27 | Czech UI → P3, unless the first beta cohort needs it (founder to answer) | Proposed 2026-12-13 | Founder |
| WCW-D28 | Launch roles owner/member only (admin, limited guest → P4); all module content in one RLS-protected `records` table; availability in its own table | Proposed 2026-12-13 | Founder |
| WCW-D29 | Spend for launch safety: database backups (Supabase paid plan or nightly pg_dump) and a Hostinger mailbox as Supabase Auth SMTP | Proposed 2026-12-13 | Founder |
| WCW-D30 | Payment scope: EUR + CZK only; Stripe Payment Links + hosted Customer Portal; one webhook Edge Function; no trial at launch; one Pro benefit (25 members + recurring shift patterns). Amends WCW-D08/D13 | Proposed 2026-12-13 | Founder |
| WCW-D31 | Scope freeze: no new modules, brand or design changes until 10 weekly active two-person spaces exist, unless a usability problem blocks launch | Proposed 2026-12-13 | Founder |
