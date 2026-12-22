# Abuse limits: sign-in codes and Free Together links (WCW-208, checked 2026-12-22)

What stops someone abusing the parts of WeCanWhen that need no account. VERIFIED = seen working or tested;
PARTIAL = known only from Supabase's documentation, or covers part of the risk; BLOCKED = needs a person.
Live was only read (settings, table sizes); no load was put on it and no code was sent.

## Sign-in codes (`/auth/v1/otp`, `/auth/v1/verify`)

| Limit | State | How we know |
|---|---|---|
| One code per address per 60 s | PARTIAL | Supabase default, changeable in the dashboard; live value not readable from here |
| All code emails together per hour | PARTIAL | Supabase starts custom SMTP at 30 an hour; live value not readable from here (brain T-051) |
| Code guesses: 360 an hour per IP, bursts of 30 | PARTIAL | Supabase's documented limit, not changeable. Codes have 8 digits (100 million) and last about an hour, so guessing from one IP is hopeless |
| CAPTCHA before a code is sent | **BLOCKED (off)** | Live answered a code request without a CAPTCHA token (a malformed address, nothing sent) |
| Resend button waits the 60 s | VERIFIED | `useResendWait`, `auth.test.ts`, `e2e/signup.cjs` |
| Message for the hourly limit says an hour | VERIFIED | `friendly()`, `auth.test.ts` |

**The gap that matters:** the hourly email limit is shared by everyone. Without a CAPTCHA, one script asking for
codes for made-up addresses can use it up, and then nobody can sign up or sign in until it refills. It also sends mail
to strangers from `hello@wecanwhen.app`, which hurts delivery. Raising the limit alone makes the second part worse;
CAPTCHA is the fix. Supabase supports Cloudflare Turnstile and hCaptcha. It needs a provider account, the secret in
the Supabase dashboard, a CSP entry in `public/.htaccess`, `captchaToken` in `sendCode`, and a privacy page line
(a new third party), so it is a founder decision. The app must ship first, then the switch: once it is on, a build
without the token cannot sign anyone in.

## Free Together links (`/t`)

The whole link lives after the `#`, which browsers don't send, so there is no server endpoint, table or storage to flood.

| Limit | State | How we know |
|---|---|---|
| 8 people, 6 ideas, 24/40 characters, 2,400 characters in all | VERIFIED | `decodeTogether` refuses more (9 people, 7 ideas and a 1 MB link tried) |
| Damaged or edited links never crash the page's decoder | VERIFIED | 100,000 randomly edited links decoded with no exception |
| Names and ideas are shown as plain text, never as HTML or links | VERIFIED | rendered by React as text; no `dangerouslySetInnerHTML` in the /t components |
| Invisible or text-reversing characters | VERIFIED (fixed here) | `together.test.ts` |
| Anyone holding a link can change a copy of it, including others' names | By design | nothing is signed or stored; the page says the week stays in the link |

## Anonymous counters the pages call

| Counter | State | How we know |
|---|---|---|
| `count_funnel_segment`, `count_import_event`: unlimited new rows | Fixed in the repo, **not applied on live** | before: 200,000 made-up campaign tags made 200,000 rows (33 MB) in 18 s locally; after: 40 tags + `other`, at most 2,000 rows a day (`counter_row_cap_test.sql`) |
| `count_together_step` | VERIFIED: fixed list, about 90 rows a day at most | the function refuses unknown steps |
| Made-up counts (numbers inflated by a script) | Accepted | stopping it needs an IP or device id, which the privacy page says we don't use. Treat sudden jumps with suspicion |

## Poll voting links (`/vote`), for completeness

128-bit random link, at most 50 guests per poll, one name each, members can turn the link off (`poll_guest_votes_test.sql`).
There is no per-minute limit on votes: someone holding a link can keep changing guest votes in that one poll.
