# Operating rules

Adopted by Plamen (founder) on 2026-12-14 as the project's operating model. The orchestrator coordinates; it never does specialist work.

## 1. Approval rule (founder, confirmed 2026-12-14 22:31 UTC)
Threads (role agents) **may, without asking first**:
- merge their **own** PRs once CI checks pass;
- apply database migrations to the live Supabase project after their tests pass;
- run releases (Release workflow).

Plamen **still approves**, explicitly and per item:
- anything about money: spending, purchases, billing activation, live Stripe;
- legal: privacy policy, terms, company details, legal review;
- pricing and plan caps;
- posting publicly, publishing content, messaging customers;
- anything in **Emilov's areas** (invites, payments, the You screen);
- anything that can't be undone (destructive data changes, deletes, history rewrites);
- changes to scope or privacy (a decision record in `operations/DECISIONS.md` first).

New tasks are **proposed** on the Board; only Plamen sets `approved`. A status claim needs evidence (link, check run, query result).

## 2. Routing: one lead per task
| If the task is mainly about… | Lead |
|---|---|
| scope, strategy, go/no-go, role conflicts, company/legal facts | CEO |
| prices, budgets, runway, unit economics, tool/agent cost | CFO |
| campaigns, social video, copy, positioning, landing messaging | CMO |
| code, PRs, migrations, releases, integrations | Claude Code |
| tests, quality gates, privacy/GDPR, security, incidents | QA and Security |
| requirements, specs, acceptance criteria | Product Manager |
| competitor/market facts, validating assumptions, funnel analysis | Research |
| sanitized user feedback triage, draft replies | Customer Support |

Work that spans roles is split into subtasks, each with one lead, linked by `blocked_by`. A feature usually goes Product Manager (spec) → Claude Code (build) → QA and Security (gate). Landing copy is CMO; landing code is Claude Code.

## 3. Priority
- **P0** launch and revenue blockers (site live, data safety, legal pages, security, payments readiness)
- **P1** viral growth funnel (Free Together, sign-up/join, landing conversion, link previews)
- **P2** retention (polls, reminders, repeating tasks, calendar)
- **P3** polish

Within a level: first what unblocks the most other tasks, then the smallest, then the nearest real deadline. Nothing is `ready`/`approved`-to-run while a `blocked_by` task is open.

## 4. Statuses
`proposed` → `approved` (Plamen only) → `in_progress` → `review` → `done`; `blocked` at any point with the reason and who unblocks it.
PRs that already exist when the vault started are seeded as `review`.

## 5. Coordination
- Before starting: check open PRs, issues and threads; don't duplicate covered work. Claim work in a GitHub issue.
- Shared docs (`RELEASE-STATUS.md`, `BACKLOG.md`, `DECISIONS.md`): fetch and merge before pushing; never force-push another session's branch.
- Emilov runs a separate project on the same repo and owns invites, payments and the You screen. Coordinate only through GitHub (issue/PR comments); never push to or merge his branches.
- Decision IDs: check `origin/main` and every open PR branch before taking one.

## 6. Reports to Plamen
At most ~12 lines, plain language, in this order: Needs your approval / In progress / Blocked / Done / Heads-up. Lead with what needs him. Terse replies (caveman mode) until he says otherwise. Full report goes to `06-Reports/`.
