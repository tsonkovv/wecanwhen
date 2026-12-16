# User emails (WCW-125, WCW-D87)

Every email a person gets from WeCanWhen, where its words and design live, and how it is sent.

| Email | Sent by | Words and design | Trigger |
|---|---|---|---|
| Sign-in code (new and returning people) | Supabase Auth, over SMTP through the Hostinger mailbox `hello@wecanwhen.app` | `supabase/templates/code.html`, built from `authCodeTemplate()` in `supabase/functions/_shared/email.ts` | Sign-in and sign-up |
| Welcome | `email-send` Edge Function → Hostinger Mail API, same mailbox | `renderEmail("welcome")` in `_shared/email.ts` | A new account whose code was typed |
| Pro trial ends in 3 days | same | `renderEmail("trial_ending")` | The person who started a space's free trial, about 3 days before it ends, unless the space bought Pro |
| Pro is on | same | `renderEmail("pro_on")` | The buyer of a subscription or lifetime pass |
| Receipts, failed payments, renewals | Stripe | Stripe Dashboard → Settings → Branding and Customer emails | Stripe |

Rules (tested in `supabase/tests/email.test.ts`): no tracking pixels or click tracking, no remote fonts, a plain-text part in every email, everything a person typed is escaped, links only go to wecanwhen.app, and the sign-in email has the code only, no sign-in link (mail scanners open links and burn the code, brain handoff T-010).

To change wording or design: edit `_shared/email.ts`, run `UPDATE_EMAIL_TEMPLATES=1 npx vitest run supabase/tests/email.test.ts` if the sign-in code email changed, open a PR. App emails change on the next deploy of `email-send`; the sign-in template must be pasted into Supabase again (step 2).

## How sending works

- `private.email_settings` is the switch, **off by default**. While off, nothing is queued.
- pg_cron calls `email-send` every 10 minutes. It queues what is due (`private.email_scan()`), claims up to 100 rows (`private.email_due`), renders, sends through Hostinger and records the outcome (`private.email_finish`).
- Only people and purchases from the moment the switch goes on get emails: nobody who signed up earlier gets a surprise welcome.
- One email per person and thing, ever (`unique (user_id, kind, ref)`). Rate limits and server errors are retried up to 5 times; a rejected message is marked failed.
- `private.email_log` holds no addresses or content (the address is read from `auth.users` at send time), keeps 30 days, and goes with the account.
- Hostinger limits: 1,000 emails a day per mailbox on Business Starter, 3,000 on Standard and Premium, 100 on trials.

The SMTP username and the Sender email in Supabase must be the same mailbox: Hostinger refuses any other From address (`553 Sender address rejected: not owned by user`), and every sign-in then fails.

## Founder setup (once, on a computer)

Nothing here goes in chat, GitHub or this repo. Tokens and passwords are typed only where named.

1. **Hostinger token.** hPanel → Emails → wecanwhen.app → Agentic Mail → API access → create a token. Scope it to the one mailbox `hello@wecanwhen.app`, with sending allowed. It is shown once.
2. **Sign-in code template.** Supabase → Authentication → Email Templates. In both **Confirm sign up** and **Magic link or OTP**: subject `{{ .Token }} is your WeCanWhen code` (code first, so it shows in the phone notification), body: the whole of `supabase/templates/code.html`. Then send yourself a code from wecanwhen.app to check.
3. **Deploy and secrets** (after the PR is merged, founder approval: live database change):
   - Apply the migration `20261216110000_user_emails.sql`.
   - Deploy the `email-send` function (`supabase functions deploy email-send`).
   - Supabase → Edge Functions → Secrets: `HOSTINGER_MAIL_TOKEN` = the token from step 1.
   - SQL editor: `select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/email-send', 'email_send_url');`
4. **Switch on** (founder): `update private.email_settings set enabled = true;`
   Switch off again any time with `enabled = false`; queued rows stay and nothing new is added.
5. **Stripe** (optional, any time): Dashboard → Settings → Branding (logo `public/brand/icon-1024.png`, colour `#3F2766`), then Settings → Customer emails → turn on successful payments and refunds.

Check what went out: `select kind, status, count(*) from private.email_log group by 1, 2;`

## Not done yet

- Emails are English only. The app speaks cs/pl/uk/bg; the person's language is not stored on the server yet.
- No invite-by-email: invites are links people share themselves. Emailing someone who never signed up needs its own privacy decision.
