# WeCanWhen: context

Sources: repo `CLAUDE.md`, `RELEASE-STATUS.md`, `docs/founder-kit/PRODUCT-CONTRACT.md`, `operations/DECISIONS.md`, project memory. Checked 2026-12-14.

## What it is
"Find time. Make plans. Do life together." A private shared-life planner for couples, households, friends, families and trips. Not a social network. PWA-first (installable web app) at https://wecanwhen.app.

## Product (built on `main`)
Spaces (personal + shared), Find time (free/busy overlap, overnight, DST-safe), plans, date polls, calendar with .ics export, tasks (incl. repeating, take turns), shopping, notes, expenses with splits and settle-up, Free Together link `/t` (no-signup growth loop), highlight tour, settings, backup export/restore, account export/delete. Details: `RELEASE-STATUS.md`.

## Tech
Next.js 16 static export served by Apache on Hostinger from the generated `release` branch. Local-first data on the device; Supabase EU project `wecanwhen` (Frankfurt) for accounts and sync. Stripe billing built but not live (no functions deployed, no secrets).

## Pricing (approved WCW-D34)
Free: personal space + up to 2 owned shared spaces, 8 people each. Pro: €4.99 / 99 CZK monthly, €39.99 / 799 CZK yearly, per selected shared space (25 people). EUR and CZK only at launch. Pro is "not on sale" until billing is enabled. Any change needs a decision record and Plamen.

## People
- **Plamen**: founder. Approves money, legal, pricing, publishing, irreversible changes (see Operating-Rules).
- **Emilov**: teammate; runs his own agent project on the same repo. **Owns invites, payments (Stripe) and the You screen.** Coordinate through GitHub only.
- Agents: Claude threads act as the roles in `02-Roles/`.
- Public contact: support@wecanwhen.app.

## Growth
Viral loop v0 = Free Together link + shareable card (WCW-032/D48), with a cookieless aggregate step counter (WCW-033/D49). Plan: growth doc (claude.ai artifact LLh5Mbg78Qi2q9Ebjjk5KT). Competitor study (artifact Cb4htv9qhb4VQPx9C6FF1b): category churns when free basics get metered; ranked MVP picks were fast availability entry, poll close-the-loop, basic reminders, RSVP feeding costs, settle-up helpers.

## Unknown
- Company legal name, address, governing law (needed for `/privacy` and `/terms`).
- Live users, revenue, runway, budget: unknown (no analytics beyond the Free Together counter; pre-launch).
- Launch date: unknown.
