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
| WCW-D24 | Sign-in by emailed 6-digit code (not magic link), so it works inside the installed iPhone app; accounts optional, local-only use stays available | Engineering | Claude |
| WCW-D25 | Named people without accounts are first-class space members; an invite link attaches an account to that person only when they accept | Engineering (privacy) | Claude |
| WCW-D33 | Account deletion (WCW-013): refused while you own a shared space that other account-holders use, so hand it over (`transfer_ownership`) or delete the space first. In others' spaces you remain as "Former member" with no name or account, so shared expense balances stay correct. Spaces only you used are deleted. Reversible: can later switch to auto-transfer. | Proposed 2026-12-13 | Founder |
| WCW-D34 | Pro prices approved: €4.99 / 99 CZK monthly, €39.99 / 799 CZK yearly, one subscription per selected shared space, all its members benefit. EUR and CZK only at launch (US/UK later). Free stays free. | Founder brief 2026-12-13 | Founder |
| WCW-D35 | Billing v1 = Stripe hosted Checkout + Billing + Customer Portal via Supabase Edge Functions (no custom payment forms or billing dashboard). Only built features are paywalled: today that is 25 people per space. Full refund = Pro ends and subscription is cancelled; past_due grace 7 days from first failure (D13); no trial until the founder approves D13; one sponsored space per person at launch. | Engineering (WCW-010); trial/grace/refund rules need founder sign-off | Claude → Founder |
| WCW-D36 | Headings use Figtree (OFL) as the Satoshi stand-in instead of Plus Jakarta Sans (visible gap before periods); UI uses one in-house line-icon set and no emoji | Engineering (design) | Claude |
