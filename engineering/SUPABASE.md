# Supabase backend (WCW-004 / WCW-018)

Project: **wecanwhen**, ref `edfmfuavmqmrdsjeqjsu`, EU (Frankfurt, eu-central-1).
The browser app uses the **publishable** key, through the cloud client in `src/lib/cloud/` (PR #10). It is public by design; row-level security protects the data. **Never** put the service-role or any `sb_secret_` key in the app or repo. The release guard blocks them.

## Schema (`supabase/migrations/`)
| Migration | What |
|---|---|
| `20261213180000_core_schema.sql` | profiles, spaces, space_members (named people without accounts allowed), invitations (hashed single-use tokens), availability, events, tasks, shopping_items, notes, polls/options/votes, expenses/shares, settlements; RLS on every table; RPCs `create_space`, `create_invitation`, `claim_invitation`, `confirm_poll`; signup trigger creates the profile + personal space |
| `20261213181500_fk_indexes.sql` | Covering indexes for all foreign keys (performance advisor) |
| `20261213190000_account_privacy.sql` | **Not yet applied (needs founder approval).** RPCs `export_my_data` (JSON of everything you can see, no invite tokens), `transfer_ownership`, `delete_my_account` (rule WCW-D33). Fixes two bugs found by tests: deleting any account that belongs to a shared space failed (member trigger blocked the FK's `user_id → null`), and deleting a space that has expenses failed (ledger FKs vs cascade order) |
| `20261225103000_save_space.sql` | RPC `save_space(id, name, kind)`: a new shared space under the id the device gave it. Called again it finds the space, takes its name and returns my member row, so an answer lost on the way makes no second one (WCW-235). `create_space` stays for app versions that are still open and goes through it: the Free limit for spaces stands in one place |
| `20270102100600_claim_leaves_link.sql` | `claim_invitation`: whoever is in the space already gets its id and uses nothing up, with somebody else's link or with their own once more (a second phone, an answer lost on the way). A used, expired or revoked link still lets nobody else in, nor anybody back in who has left (WCW-274) |

Rules enforced in the database: membership is the only way to read or write a space's content. Free caps (WCW-D71): 2 owned shared spaces, one of up to 4 people and one of up to 2, with pending invites counted; a Pro space holds 8 and doesn't count toward the 2 (`private.member_cap`, migration `20261215042000_free_group_limits.sql`). Spaces already over a cap keep everyone; only new people and invites stop. Only admins change roles. Nobody becomes owner by update. Accounts attach to a named person only by accepting an invite. Expense shares must add up to the total. A poll confirms once and needs a vote. Cross-space references are blocked by composite foreign keys.

Applied to the project on 2026-12-13 through the Supabase MCP tools. `account_privacy` through `together_counter` (6 migrations) applied 2026-12-14; live `rls_test` 26/26 afterwards. `harden_rls` applied 2026-12-14 (founder, SQL editor). `founder_hq` is **not** applied. **Apply new migrations in filename order and commit them here first.**

## Tests
Local and CI: `scripts/test-db.sh` creates a throwaway database on any Postgres (env `PGHOST`/`PGPORT`/`PGUSER`), loads `supabase/tests/local/supabase_shim.sql` (minimal auth schema and roles, never for the real project), applies every migration in order and runs every `supabase/tests/*.sql`. CI job `database` runs it on Postgres 17 for every PR.

Billing lifecycle tests (Vitest, `supabase/tests/*.test.ts`) need a running database: `npm run test:db` starts one with `scripts/pg-local.sh`, applies the shim and all migrations, runs them, and stops it.
`supabase/tests/account_test.sql`: 19 checks for export, ownership transfer and account deletion.

`supabase/tests/rls_test.sql`: 27 isolation and integrity checks with three fictional users (owner, invited member, outsider). They cover reads, writes, invites, roles, ownership, expenses, polls and anonymous access. Run it as the database owner (SQL editor or MCP `execute_sql`). It always rolls back and ends with `ALL PASSED (n checks)` or `FAILED: <check>`. Last run 2026-12-13, with one check fewer: **26/26 passed**.

Security advisor: intentional warnings for `create_space`, `save_space`, `create_invitation` and `claim_invitation`. These are `SECURITY DEFINER` functions callable by signed-in users. Each checks the caller's rights itself, and the test suite covers each one.

## What the app keeps in the browser (`src/lib/store.ts`, `src/lib/cloud/sync.ts`)
The app works on its own copy and syncs when it can. Every window of the app on the device shares these:

| Key | What is in it |
| --- | --- |
| `wcw-data-v1` | the data |
| `wcw-outbox-v1` | changes that wait to go up, each marked with when and in which window it was made |
| `wcw-outbox-held-v1` | changes the server didn't take, kept on this device (WCW-D144) |
| `wcw-outbox-done-v1` | ids of what was dealt with in the last minute, so that no window sends it again (WCW-D146) |
| `wcw-sync-awake` | a time: the window that syncs just now is awake (WCW-D146) |

Before you change any of them in code, read what is stored (`latestState()`, `reread()`, `catchUp()`): another window may have been there. The rules are WCW-D52, D144, D145, D146 and D149; two windows are tested in `src/lib/cloud/sync.test.ts` and `e2e/two-windows.cjs`.

A waiting change says whether its row was there before (`edit`) and which cost it corrects (`corrects`). An `edit` goes up as an update, never as an upsert: an upsert would make again what somebody deleted meanwhile (WCW-D149). So a new kind of thing writes its row with `write()` in `apply()`, and gets a line in `CHANGES` in `sync.test.ts`.

## Sign-in (client: PR #10, `src/lib/cloud/`)
Email **one-time code** (`signInWithOtp` → `verifyOtp`, type `email`). We use a code rather than a magic link because a link opens in Safari, outside the installed iPhone app, so the person would not end up signed in inside the app.

### Founder setup needed (Supabase dashboard)
1. **Authentication → Email Templates**: the branded code email is `supabase/templates/code.html` (both *Confirm sign up* and *Magic link or OTP*); see `engineering/EMAIL.md`. Minimal fallback:
   Subject `Your WeCanWhen code: {{ .Token }}`, body `<h2>Your sign-in code</h2><p>Enter this code in WeCanWhen: <strong>{{ .Token }}</strong></p><p>It expires soon. If you didn't ask for it, ignore this email.</p>`
   Without this, the email contains only a link.
2. **Authentication → SMTP Settings**: the built-in sender only delivers to Supabase team members, a few per hour. For real users, configure SMTP, e.g. a Hostinger mailbox `hello@wecanwhen.app` (host `smtp.hostinger.com`, port 465 SSL). Enter the password only in the dashboard. Then raise the email rate limit under **Authentication → Rate Limits**.
3. **Authentication → URL Configuration**: Site URL `https://wecanwhen.app`.

## Lessons from testing sign-in against the real project (2026-12-13)
- An invalid address returns `400 email_address_invalid`. Show "check the email address", not a code error.
- The built-in sender hits `429 over_email_send_rate_limit` after a few emails per hour across the whole project.
- In Node/Vitest `navigator.onLine` is `undefined`. Check `=== false` for offline, or tests report "offline".
- The release build needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` set in `.github/workflows/release.yml` for the cloud client to switch on.
