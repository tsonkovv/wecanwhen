# Supabase backend (WCW-004 / WCW-018)

Project: **wecanwhen**, ref `edfmfuavmqmrdsjeqjsu`, EU (Frankfurt, eu-central-1).
The browser app uses the **publishable** key, through the cloud client in `src/lib/cloud/` (PR #10). It is public by design; row-level security protects the data. **Never** put the service-role or any `sb_secret_` key in the app or repo. The release guard blocks them.

## Schema (`supabase/migrations/`)
| Migration | What |
|---|---|
| `20261213180000_core_schema.sql` | profiles, spaces, space_members (named people without accounts allowed), invitations (hashed single-use tokens), availability, events, tasks, shopping_items, notes, polls/options/votes, expenses/shares, settlements; RLS on every table; RPCs `create_space`, `create_invitation`, `claim_invitation`, `confirm_poll`; signup trigger creates the profile + personal space |
| `20261213181500_fk_indexes.sql` | Covering indexes for all foreign keys (performance advisor) |

Rules enforced in the database: membership is the only way to read or write a space's content. Free caps: 2 owned shared spaces and 8 people per space, with pending invites counted. Only admins change roles. Nobody becomes owner by update. Accounts attach to a named person only by accepting an invite. Expense shares must add up to the total. A poll confirms once and needs a vote. Cross-space references are blocked by composite foreign keys.

Applied to the project on 2026-12-13 through the Supabase MCP tools. **Apply new migrations in filename order and commit them here first.**

## Tests
`supabase/tests/rls_test.sql`: 26 isolation and integrity checks with three fictional users (owner, invited member, outsider). They cover reads, writes, invites, roles, ownership, expenses, polls and anonymous access. Run it as the database owner (SQL editor or MCP `execute_sql`). It always rolls back and ends with `ALL PASSED (n checks)` or `FAILED: <check>`. Last run 2026-12-13: **26/26 passed**.

Security advisor: three intentional warnings for `create_space`, `create_invitation` and `claim_invitation`. These are `SECURITY DEFINER` functions callable by signed-in users. Each checks the caller's rights itself, and the test suite covers each one.

## Sign-in (client: PR #10, `src/lib/cloud/`)
Email **one-time code** (`signInWithOtp` → `verifyOtp`, type `email`). We use a code rather than a magic link because a link opens in Safari, outside the installed iPhone app, so the person would not end up signed in inside the app.

### Founder setup needed (Supabase dashboard)
1. **Authentication → Email Templates → Magic link or OTP**: put the code in the email, e.g.
   Subject `Your WeCanWhen code: {{ .Token }}`, body `<h2>Your sign-in code</h2><p>Enter this code in WeCanWhen: <strong>{{ .Token }}</strong></p><p>It expires soon. If you didn't ask for it, ignore this email.</p>`
   Without this, the email contains only a link.
2. **Authentication → SMTP Settings**: the built-in sender only delivers to Supabase team members, a few per hour. For real users, configure SMTP, e.g. a Hostinger mailbox `no-reply@wecanwhen.app` (host `smtp.hostinger.com`, port 465 SSL). Enter the password only in the dashboard. Then raise the email rate limit under **Authentication → Rate Limits**.
3. **Authentication → URL Configuration**: Site URL `https://wecanwhen.app`.

## Lessons from testing sign-in against the real project (2026-12-13)
- An invalid address returns `400 email_address_invalid`. Show "check the email address", not a code error.
- The built-in sender hits `429 over_email_send_rate_limit` after a few emails per hour across the whole project.
- In Node/Vitest `navigator.onLine` is `undefined`. Check `=== false` for offline, or tests report "offline".
- The release build needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` set in `.github/workflows/release.yml` for the cloud client to switch on.
