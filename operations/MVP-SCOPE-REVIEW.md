# MVP scope review — 2026-12-13 (WCW-021)

**Status: Proposed. Nothing here changes scope until the founder approves it** (CLAUDE.md, *Founder authority*). Decisions WCW-D24…D31 in `operations/DECISIONS.md` record the proposals. After approval, `operations/BACKLOG.md` is reprioritised and one GitHub issue is opened per item on the critical path.

Goal: the smallest product customers genuinely want to use and pay for, launched as early as is safe. Brand and design are frozen (WCW-D21); nothing below touches them.

## 1. Where we are (observed in the repository and on wecanwhen.app)
- 0.3.x is live and works well **on one device**. All data is in localStorage. "People" in a space are names typed by one user, not accounts.
- That means the product's core promise, *find time together*, can't happen yet: my partner can't mark their own free/busy from their phone. Without that, nobody gets a reason to come back or to invite anyone. **The single gap between today and genuine value is accounts + shared spaces + invite links.**
- The backlog still puts three items on the critical path that are blocked on a repository nobody has provided (WCW-001 audit, WCW-003 migration, WCW-006 legacy parity). They only affect the founder's own household.
- There is no way for a visitor to send feedback or join a list, so we can't collect the evidence that P4 items need.
- No open GitHub issues; the backlog lives in `operations/BACKLOG.md`.

## 2. The five questions, applied
| Question | What it removes from the launch path |
|---|---|
| Does it stop customers *using* it? | Push, guest links, offline writes, Czech UI (if the first cohort reads English), metrics dashboards, Realtime |
| Does it stop customers *paying*? | Only Stripe + one real Pro benefit + terms. Trials, multi-currency, space transfer, multi-space billing don't |
| Material security/legal risk? | Kept: RLS + negative tests, invite claim safety, privacy notice, provider identification, backups, CSP, deletion route, honest landing copy |
| Can we reuse something? | Supabase Auth (magic link), Supabase RPCs instead of Edge Functions, one generic records table, Stripe Payment Links + hosted Customer Portal, Stripe Tax, the Hostinger mailbox as SMTP, plain SQL instead of an analytics stack, the existing JSON backup for export |
| Can it ship later? | Legacy migration, server-side Find time, admin/limited-guest roles, local→cloud import, Realtime, self-serve deletion |

## 3. Classification of every remaining requirement
P0 = prevents a safe public launch · P1 = needed for genuine customer value · P2 = needed before accepting payment · P3 = after launch · P4 = only with evidence of demand.

### P0 — safe public launch
| Item (backlog ID) | Simplest acceptable implementation |
|---|---|
| **Auth** (WCW-004/018) | Supabase Auth **email magic link / OTP only**. No passwords, no social login. Session in the Supabase client; CSP (below) limits the XSS exposure of that token. |
| **Tenant isolation** (WCW-004) | Tables: `profiles`, `spaces`, `memberships(space_id,user_id,role)`, `invites`, `availability`, `records`. RLS on every table through one `is_member(space_id)` SQL function. Roles **owner / member only**. |
| **Negative cross-space tests** (WCW-004) | One script against the local Supabase stack (`supabase start`) in CI: user B can't select/insert/update/delete anything in user A's space, can't add themselves to memberships, can't raise their own role, can't reuse an expired or used invite. |
| **Invite claim** (WCW-004) | A `claim_invite(token)` Postgres function (`security definer`, a single transaction, `for update` on the invite row, member cap checked inside it). Random 128-bit token, 7-day expiry, single use. **No Edge Function needed.** |
| **Production email** | Supabase's built-in email sender is rate-limited and not meant for production. Point Supabase Auth SMTP at a **Hostinger mailbox we already pay for** (e.g. `hello@wecanwhen.app`). |
| **Backups** | Real user data needs restorable backups. Either the Supabase paid plan (daily backups; free projects also pause when idle: check the current terms) **or** a nightly `pg_dump` GitHub Action into private storage. **Founder spend decision (WCW-D29).** |
| **Privacy notice + provider identification** (part of WCW-013) | One static `/privacy` page: controller identity and contact, what we store (email, spaces, free/busy, content), processors (Supabase EU, Hostinger, the mail provider), legal basis, retention, rights, how to request deletion/export. Provider identity on `/privacy` and in the footer. The agent drafts it; **the founder or a professional signs it off.** |
| **Deletion and export** | At launch: export = the existing JSON backup; deletion = an email request handled by hand within 30 days, documented in `/privacy`. Self-serve deletion is P3. |
| **Honest public copy** | Update the landing FAQ "Where is my data stored?" (it currently says nothing leaves the device), the roadmap and the in-app copy in the same release that turns sync on. Keep "no ads, no tracking" true: **no third-party analytics scripts**. |
| **Security headers** | Add a `Content-Security-Policy` to `public/.htaccess` (self + the Supabase project URL in `connect-src`). Run Supabase's security advisors before release. The service role key never leaves Supabase. |
| **Service worker** | Keep caching static assets only, never Supabase API responses (already the case; add an e2e assertion). |

### P1 — genuine customer value
| Item | Simplest acceptable implementation |
|---|---|
| **Shared spaces across phones** (WCW-009 reduced, WCW-018) | **Online-first.** Read and write through Supabase; refetch on focus and on pull-to-refresh. Offline: show the last data already on screen plus a "you're offline, changes need a connection" banner. No mutation queue, no IndexedDB layer. |
| **One generic content table** | `records(id, space_id, kind, data jsonb, created_by, updated_at, deleted_at)` for events, tasks, shopping, notes, polls, expenses and settlements. One RLS policy, one test set, one repository module replacing `store.ts`; the domain logic in `src/lib/domain` stays as it is. Last-write-wins per record. A poll's confirmed event uses the poll id as its id, so confirming twice can't create two events. `availability` gets its own table because it carries `user_id` and must stay free/busy only. |
| **Invite link UX** | Owner taps "Invite", gets a link to share in any messenger (Web Share API, copy fallback). The recipient opens it, signs in with a magic link, joins. |
| **Find time with real members** (WCW-007) | The existing client-side logic over the members' availability rows. Add the missing DST and overnight test fixtures (cheap, protects the core feature). |
| **Feedback channel** | A `mailto:` "Send feedback" link in You and in the landing footer. This is how P4 items earn their way in. |
| **Activation measure** (WCW-014 reduced) | One saved SQL query on our own tables for the north star (spaces where 2+ members made a shared action in 7 days) and invite acceptance. No event pipeline, no SDK. |
| **Real-device check** (WCW-011/015) | 30 minutes of the founder's time on one iPhone (Safari, Add to Home Screen) and one Android (Chrome): install, sign in, accept invite, offline banner. Can be done on today's release, now. |
| **Accessibility pass** (part of WCW-013) | Run axe in the existing Playwright e2e on the main screens and fix serious/critical findings only. |
| **Minimal terms of use** | A short `/terms` page for the free service (acceptable use, no warranty, termination). Replaced by full consumer terms in P2. |

### P2 — before accepting payment
| Item | Simplest acceptable implementation |
|---|---|
| **Final price** (WCW-D08) | Founder approves one monthly and one annual price. Launch in **EUR and CZK only**. |
| **Checkout** (WCW-010) | **Stripe Checkout via Payment Links** with `client_reference_id = space_id`, opened only for the space owner. No custom checkout code. |
| **Entitlements** | One Edge Function: verified Stripe webhook → upsert `space_entitlements` (idempotent on event id, latest-state reconciliation by fetching the subscription). The existing `entitlements.ts` decides access from that row. Never unlock from a success URL. |
| **Manage/cancel/refund** | Stripe's hosted **Customer Portal** link. Refunds handled by the founder in the Stripe dashboard; the webhook revokes. |
| **Tax** | Stripe Tax. Professional check of Czech/EU VAT and merchant setup. |
| **Consumer terms, withdrawal and refund policy** | Written for EU consumers, professionally reviewed. |
| **One real Pro benefit** | Pro must give a reason to pay. Recommend **25 members + recurring shift patterns** (the launch audience is couples on mismatched shifts). Every other Pro item in the contract is P4 until customers ask for it. |
| **Free caps enforced server-side** | 2 owned shared spaces and 8 members checked inside `create_space()` and `claim_invite()`. Over-cap on expiry: block new invites and new Pro writes, never remove members or data (contract). |
| **Founder legacy entitlement** (WCW-D11) | One manual row in `space_entitlements`. No code. |
| **Trademark knock-out search** (WCW-D03) | EUIPO + USPTO + Czech register search before paid marketing. The founder or counsel does it. |
| **Stripe test-mode run** | Test cards for success, failure, cancel, refund, and a replayed/out-of-order webhook. Live charges only with founder approval. |

### P3 — after launch
- Self-serve account deletion and in-app data export from the server.
- Import of on-device (0.3.x) data into the cloud. The existing backup file keeps it safe meanwhile.
- Supabase Realtime live updates (refetch-on-focus covers launch).
- Offline write queue (WCW-009).
- Guest RSVP/vote links without an account (WCW-009). Magic-link sign-in is the launch path; add guest links if invite drop-off shows sign-in is the blocker.
- **Czech UI** (WCW-005): P3 **if** the first beta cohort reads English. If the founder's first users are Czech-only, it moves to P1 (founder question in WCW-D27).
- Web Push (WCW-012).
- Hostinger ↔ GitHub auto-deploy; re-enabling the Hostinger CDN.
- Legacy household audit, migration and parity (WCW-001/003/006): the founder's household keeps its current app until the new one is proven, then a one-off move.

### P4 — only with evidence of demand
- Admin and limited-guest roles; ownership transfer flows beyond "email us".
- Server-side Find time computation.
- Annual trial (and its eligibility logic), USD/GBP prices, multi-space billing, sponsor transfer.
- Pro modules: meal planning/inventory, detailed budgets/exports/rules, trip itineraries/packing, albums/storage, advanced reminders, widget customisation.
- Pet care, orders, daily photo (listed under Free in the contract, not built).
- Calendar integrations, native apps.
- Brand extras: founder photos, Satoshi font files (frozen: Plus Jakarta Sans stays).
- Full metrics dashboard and social analytics stack.
- WCW-020 helper agents: internal tooling, not product. Keep, but off the critical path.

## 4. Proposed scope changes (need founder approval)
| # | Change | Why | Decision |
|---|---|---|---|
| 1 | Take WCW-001/003/006 (legacy repo, migration, parity) **off the launch path** → P3 | Blocked on a missing repo; affects one household; no customer is blocked by it | WCW-D24 (revises WCW-D01) |
| 2 | **Approve the stack (ADR-004 / WCW-D15)** now, without waiting for WCW-001 | Everything in P0/P1 depends on it | WCW-D15 |
| 3 | **Online-first sync**: no offline write queue, no IndexedDB layer at launch | Removes the largest piece of WCW-009 | WCW-D25 |
| 4 | **Guest links → P3**; invite = account via magic link | Guest scoping/expiry is a second auth system | WCW-D26 |
| 5 | **Czech UI → P3** unless the first cohort needs it | i18n of every screen before launch | WCW-D27 (founder answers) |
| 6 | **Roles owner/member only**; one generic `records` table | Fewer policies, fewer tests, one data layer | WCW-D28 |
| 7 | **Spend:** backups (Supabase paid plan or nightly dump) + Hostinger mailbox as SMTP | Required for safe handling of real data | WCW-D29 |
| 8 | **Payment scope:** EUR + CZK, Payment Links + Customer Portal, **no trial at launch**, one Pro benefit (25 members + recurring shifts) | Smallest billing that is safe and gives a reason to pay | WCW-D30 (amends WCW-D08/D13) |
| 9 | **Freeze**: no new modules, brand or design changes until 10 active two-person spaces exist | Keeps the MVP from growing without evidence | WCW-D31 |

## 5. Critical path
```
F0  Founder approvals: D15, D24–D31                (day 0, blocks everything below)
 │
 ├─► A1 Supabase schema + RLS + is_member + claim_invite + create_space   ─┐
 │       (migrations in repo)                                              │
 │   A2 Negative cross-space tests in CI  ◄── A1                           │
 │   A3 Auth UI (magic link) + SMTP  ◄── A1, C2                            │
 │   A4 Data layer: replace store.ts with Supabase repository  ◄── A1      │
 │   A5 Invite link UX  ◄── A3, A4                                         │
 │   A6 CSP + advisors + SW no-API-cache assertion + e2e on two accounts ◄─┘
 │
 ├─► B1 /privacy + provider identity + /terms (draft → founder/legal sign-off)
 │   B2 Landing/FAQ/in-app copy for sync  ◄── A4 behaviour fixed
 │
 ├─► C1 Backups decision + setup   C2 SMTP mailbox   C3 device check on today's release
 │
 ▼
R1 Private beta release (founder-approved)  ◄── A6, B1, B2, C1, C2
R2 Public launch after ~2 weeks of beta with no P0 issues
 │
 ▼
P2 track (only after R1): D08 price → Stripe test mode → Edge Function webhook → Pro benefit → consumer terms/tax → founder approves live charges
```
Longest chain: **F0 → A1 → A4 → A5 → A6 → R1.** Everything else runs beside it.

## 6. What can run in parallel
| Track | Owner | Can start | Items |
|---|---|---|---|
| A. Backend + data layer | Claude | After F0 | A1→A6 (sequential) |
| B. Legal + copy | ChatGPT (CEO) drafts; founder signs off | **Now** | B1 now; B2 once A4 is merged |
| C. Founder ops | Founder | **Now** | C1 backups/plan, C2 mailbox for SMTP, C3 real-device check, trademark knock-out search (P2, can start anytime) |
| D. QA hardening | Claude or ChatGPT | **Now** (no backend needed) | DST/overnight fixtures for Find time, axe in e2e, feedback `mailto:` link |
| E. Billing | Claude | After R1 and D08 | P2 track |

## 7. Founder decisions requested (in order of impact)
1. Approve **WCW-D15** (stack) and **WCW-D24** (legacy off the launch path). These two unblock the critical path.
2. Approve **WCW-D25, D26, D28** (simplifications to sync, guests, roles/data model).
3. Answer **WCW-D27**: is the first beta cohort comfortable in English?
4. Approve **WCW-D29** spend (backups) and provide an SMTP mailbox.
5. Approve **WCW-D31** (scope freeze rule).
6. **WCW-D30** (payment scope) can wait until after the private beta starts.
