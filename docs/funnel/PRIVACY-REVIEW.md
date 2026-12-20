# Privacy review: full-funnel measurement (WCW-186, WCW-D110)

Reviewer: Claude (QA and Security role), 2026-12-20. Not legal advice; Plamen decides the copy.

## What is collected

| Item | Personal data? | Why not |
| --- | --- | --- |
| Counter steps (day, step, number) | No | no user, session, device id, IP or time of day; an anonymous RPC adds 1 |
| Segment labels (language, device class, channel, medium bucket, campaign tag) | No, on their own | fixed lists checked by the database; campaign must look like our own tag (`^[a-z0-9][a-z0-9_-]{0,31}$`), so an email or a name cannot be stored (tested) |
| Combinations of labels | Low risk | day-level only; every view and the export merge cells under 5 into "(small)" |
| sessionStorage `wcw-visit`, `wcw-tags` | Device storage | per tab only, gone when the tab closes; no cookie; the same pattern as the channel tag the privacy page already describes behind `CHANNEL_COUNT_ON` |
| Server counts (trials, paid, gifts, spaces) | Counted from existing records | views return numbers per week, never ids; tested that the export holds no ids, names or emails |

Request hygiene: `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `keepalive`, no-store. The
Supabase project is in Frankfurt (EU). Hosting/API logs (IP) are the same as for every existing
request; this adds none of its own.

## Consent (ePrivacy / GDPR)

- No cookies and no identifier, so no consent banner under the current reading the privacy page
  already relies on (aggregate, cookieless counting). The per-tab sessionStorage flag is the one
  point a strict reader could call non-essential storage. Options if Plamen wants zero doubt: drop
  `wcw-visit` (count visits per page load instead, slightly overcounts) and keep tags in memory only.
- Lawful basis: legitimate interest in knowing which steps work, with no data about any person.
- Deletion: nothing to delete per person, because nothing is stored per person.

## Gaps found in the current privacy page (live today)

1. The page says "We count Free Together steps". Since PRs 318/330/332 the app also counts in-app
   steps (first_plan, plan_kept, today_open, overlap_shown, plan_from_overlap, rota_autofilled,
   plan_rescued, answer speed buckets). Still aggregate and cookieless, but the wording is narrower
   than what is counted. The new paragraph (behind `FUNNEL_COUNT_ON`) covers all of these and
   changes the summary bullet to "steps in the app". **Recommend Plamen OKs it.**
2. `CHANNEL_COUNT_ON` is still off, so `from_*` / `join_*` / `page_*` are not sent. The new
   paragraph also describes channels; the channel paragraph can be switched on with it.

## Red zone (Plamen said yes on 2026-12-20 11:04 UTC: counting + weekly export)

- Switching `FUNNEL_COUNT_ON` to true (shows the new privacy paragraph and starts sending).
- Applying 20261220110000_full_funnel.sql on the live database (additive; nothing is sent before the switch).
- Turning on the weekly export into the private brain repo (aggregate only, but data leaves Supabase).

## Kill rule

Any privacy complaint or sign of identifiable data: merge further (raise the small-cell floor) or
remove the step/label, then say so in the decision log.
