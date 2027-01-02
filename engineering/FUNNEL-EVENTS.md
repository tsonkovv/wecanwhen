# Funnel event dictionary (WCW-186, WCW-D110, brain T-080)

One place that says what WeCanWhen counts, where each number comes from, and whether it is live.
Everything here is **aggregate and first-party**: Supabase tables that hold a day, a step name and a
number (plus, for seven steps, a few fixed-list labels). No cookies, no user, space, device id, IP,
referrer, name, plan title, free text or time of day. No third-party tracker.

## How counting works

| Mechanism | Table | Sent by | Who can read |
| --- | --- | --- | --- |
| Step counter (WCW-D49) | `public.together_counts (day, step, n)` | browser, `count_together_step(step)` via `src/lib/togetherCount.ts` | founder only (SQL editor); RLS on, no policies |
| Segment counter (new, WCW-186) | `public.funnel_segments (day, step, lang, device, channel, medium, campaign, n)` | browser, `count_funnel_segment(...)` via `src/lib/funnelCount.ts` | founder only |
| Pro moments | `public.pro_counts (day, variant, step, n)` | signed-in browser, `count_pro_step` (`src/lib/cloud/proExperiment.ts`) | founder only |
| Server records | `public.spaces`, `private.space_trials`, `private.space_subscriptions`, `private.space_lifetime_passes`, `private.pro_gifts` | app + Stripe webhook | views count rows only, never return ids |

Daily caps (WCW-208, `20261222121500_counter_row_cap.sql`): after 40 different campaign tags in a day a new tag counts as
`other`, and after 2,000 rows in a day new combinations are not counted (same row cap for calendar import counts).

Switches (in code, so a change is a reviewed PR):

| Switch | File | State | Covers |
| --- | --- | --- | --- |
| `SIGNUP_COUNT_ON` | `src/lib/domain/signupSteps.ts` | **on** | signup_cta / code_sent / done / space |
| `PLAN_COUNT_ON` | `src/lib/domain/planCount.ts` | **on** (Plamen 2026-12-20, PR 338) | pricing → checkout steps |
| `CHANNEL_COUNT_ON` | `src/lib/domain/channels.ts` | off (waits on Plamen, WCW-D77 privacy paragraph) | from_/join_/page_ steps |
| `FUNNEL_COUNT_ON` | `src/lib/domain/funnelCount.ts` | **on** (Plamen 2026-12-20, WCW-D110; live from the next release) | visit, plan_made, sunday_*, rota_saved and all segments |
| `WAVE1_COUNT_ON` | `src/lib/domain/waveCount.ts` | off (waits on Plamen: its sentence on the privacy page, WCW-D162) | the seven Wave 1 steps below; needs `FUNNEL_COUNT_ON` too |

Setting `FUNNEL_COUNT_ON` back to false and releasing stops all new counting and hides its privacy paragraph (rollback).

## The funnel, step by step

"Live" = counted in production today. "Off" = built, waits on a switch. Counter steps count times
it happened, not people (a person who opens a link twice in two tabs counts twice).

**From the release after 0.7.4 four of them mean less than before (WCW-252), so don't compare across that day.** They
counted the tap, and the sender and the app as well; now they count what happened: `visit` leaves out the app and links
that hold somebody's times, `link_sent`, `link_nudged`, `link_extended` and `result_shared` count once the share sheet or
the clipboard took the link, `link_opened` once per link and tab, `answered` leaves out the sender's own second answer.
From the release with WCW-263 `answered` and `link_opened` also leave out whoever answered that link before and now opens
somebody else's answer to it: in a group they counted once per link that came back.
What no counter can tell without an identifier: the sender who opens the own link in another browser counts as
`link_opened`, and a share sheet that took a link doesn't say that anybody got it.

| # | Funnel stage (Muse) | Event | Source | When it fires | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Visitor | `visit` | together_counts + segments | first page of a browser tab (sessionStorage flag), when it isn't under /app (every start from the Home Screen was one) or a /t link with somebody's times (that is `link_opened`) | on |
| 1a | Visitor by channel | `from_<channel>` / `join_<channel>` | together_counts | visit arrived via `?s=` / `utm_source` / search engine; sign-up finished in that visit | off (CHANNEL) |
| 1b | Search pages | `page_groups` … `page_couples` | together_counts | intent page opened | off (CHANNEL) |
| 2 | Link created | `link_made` (+ `shifts_link_made`) | together_counts + segments | Free Together link made | live |
| 2a | Link sent | `link_sent`, `link_nudged`, `link_extended` | together_counts | the share sheet or the clipboard took the link: sent / a nudge after a day (a plain "Send again" isn't counted) / kept going a week. A closed sheet counts nothing | live |
| 3 | Partner opens | `link_opened` | together_counts + segments | somebody who isn't in it opens a link, once per link and tab, never on the phone it was sent from | live |
| 4 | Partner answer | `answered`; speed `answer_fast`, `answer_under_30s`, `answer_under_60s`, `answer_slow`; `answer_chips`, `answer_resumed` | together_counts (+ segments for `answered`) | somebody gives their free times, also somebody added on the sender's phone; not the sender's own second answer | live |
| 4a | Groups | `three_in`, `four_in` | together_counts | somebody's times made it three, or four, people in one link: by answering a link that had two in it, or by putting the answers together. `four_in` is "a link that got 3 answers" (WCW-263) | from the release with WCW-263; its migration first |
| 4b | The loop | `own_link` | together_counts | a link made on a phone that has answered somebody else's, as long as that one still runs (WCW-263) | from the release with WCW-263; its migration first |
| 5 | Overlap | `overlap_shown` (Today only, once a day per device); result screen `result_shared`, `card_saved`, `result_planned` | together_counts | Today shows a shared time / the result left the phone / the picture was saved or shared / tapped into a calendar. `overlap_shown` stays Today's: `private.loop_metrics` divides plans by it, and /t makes none (WCW-252) | live |
| 6 | Plan made | `plan_made` (every new plan); `first_plan` (once per device, ever); `plan_from_overlap` | together_counts | plan added in any form / Find time | live |
| 7 | Plan kept | `plan_kept` ("it happened" tap), `kept` (Free Together kept as a space) | together_counts | | live |
| 8 | Sign-up | `signup_cta`, `signup_code_sent`, `signup_done`, `signup_space` | together_counts (+ segments for `signup_done`) | | live |
| 9 | Paywall view | `paywall_shown`, `trial_offer_shown`, `see_pro_tapped`, `moment_*_shown` | pro_counts (by variant) | signed-in, Pro screen shown | live |
| 9a | Pricing → checkout | `pricing_view`, `plan_free/monthly/annual/lifetime`, `intent_gate`, `intent_signup_done`, `checkout_view`, `intent_checkout_view` | together_counts (+ segments for `pricing_view`, `checkout_view`) | | live (since release of PR 338) |
| 10 | Trial start | rows in `private.space_trials`; also `trial_started` in pro_counts | server | trial started | live |
| 10a | Checkout opened | `checkout_opened` (pro_counts), per moment in `pro_checkout_moments` | server-side count | | live |
| 11 | Paid | new rows in `space_subscriptions` (not incomplete) + `space_lifetime_passes` | Stripe webhook → server | | live |
| 12 | Sunday minute | `sunday_shown` (asked for a plan), `sunday_planned` (Plan it / Ask with a poll) | together_counts | Today, Sunday minute step 2 | on |
| 13 | Rota change | `rota_saved` (pattern saved or changed), `rota_autofilled`, `plan_rescued` (shift change moved a plan) | together_counts | | live |
| 14 | Gift redemption | `private.pro_gifts.paid_at` / `redeemed_at` | server | | live table; gifts themselves off (WCW-D100) |
| — | Daily open | `today_open` | together_counts | once a day per device | live |

## PostHog EU (WCW-193, off)

Seven of these steps can also go to PostHog EU, only after a visitor taps Yes, so a funnel can be read per browser:
`visit`→`visitor_landing`, `link_made`→`link_created`, `answered`→`partner_answered`, `overlap_shown` (+ /t result)→`overlap_shown`,
`plan_made`→`plan_created`, sign-up screen shown→`signup_started`, `checkout_view`→`checkout_started`. The counter above stays the
number of record. Off until `POSTHOG_ON`; details and Plamen's steps in `engineering/POSTHOG.md`.

## Wave 1 (WCW-259 to WCW-262)

Seven more steps of the same daily counter, `count_together_step(step)`: a day, a step name and a number. They never go to
PostHog and are never split into segments. What somebody typed, a name, a time or an id is not in them.

| Step | When it fires | Slice |
| --- | --- | --- |
| `drop_created` | a line in the one field was read and shown as a card, once each time the field is opened (not per letter) | 1 |
| `drop_confirmed` | the card's button was tapped and the thing was added | 1 |
| `partner_answered` | somebody answered a question another person asked them (a plan, a poll, a task, shopping, a cost), on Today, in *Who’s in* or in the poll itself. Changing the answer counts again. A vote from a poll's link, without the app, isn't counted here | 1 |
| `low_battery_proposed` / `low_battery_accepted` | “Take it easy today” was tapped and a lighter day shown / it was taken (“Make it lighter” or “Take it easy”) | 2, on since 0.9.0 |
| `score_tick` | something ticked off that gave the week a point: a task, a chore, something bought, or a plan that happened, while Today was on the screen. Taking it back counts nothing | 3, on since 0.9.0 |
| `week_picture_shared` | the week's picture was handed to another app or saved, from any of the places it opens from. Closing the phone's own share sheet counts nothing | 4, off until `NEXT_PUBLIC_WEEK_PICTURE` |

`private.wave1_weekly` (SQL editor) gives them per ISO week, with `confirmed_per_created` (guardrail) and
`answered_per_confirmed` (north star). The second is an upper bound: in a group one thing can get several answers, and a
thing somebody added for themselves gets none.

### WeCanEat (WCW-212, off)

Five more PostHog events exist in code but are dropped before sending until `COUNT_APPROVED` in `src/lib/domain/mealFlag.ts` is true (needs Plamen's yes to new privacy and consent wording): `meals_offered` and `meals_enabled` (once per device; their ratio is the kill rule, under 10 % after two pushes hides the module), `meal_planned`, `list_generated`, `cooked`. Never which meal. No first-party daily totals.

## Segments (the split Muse asked for)

Only for `visit`, `link_made`, `link_opened`, `answered`, `signup_done`, `pricing_view`, `checkout_view`.

| Label | Values | Worked out on the device from |
| --- | --- | --- |
| `lang` | en, cs, pl, uk, bg | `<html lang>` (site or app language) |
| `device` | phone, tablet, desktop | coarse pointer + shortest screen side < 600 px. Size never sent |
| `channel` | direct, tiktok, instagram, facebook, reddit, youtube, search, plan, card | `?s=` / `utm_source` map / search-engine referrer (`domain/channels.ts`). Referrer never sent |
| `medium` | none, paid, social, email, referral, other | `utm_medium` bucket (`mediumOf`). Raw value never sent |
| `campaign` | none, other, or a tag matching `^[a-z0-9][a-z0-9_-]{0,31}$` | `utm_campaign`, lower-cased; anything else becomes `other` |

Tags are kept for the tab only (sessionStorage `wcw-tags`), so a sign-up later in the same visit
is credited to the ad it came from. They are removed from the address bar on arrival.

## Founder views (SQL editor, project `wecanwhen`)

| View | Grain | Use |
| --- | --- | --- |
| `private.funnel_weekly` | ISO week, last 12 | **the whole funnel** in one row per week + `answer_rate`, `visit_to_signup`, `paid_per_trial` |
| `private.funnel_weekly_segments` | week × step × labels | splits; any cell under 5 merged into one `(small)` row per week and step |
| `private.space_cohorts` | shared spaces by creation week | trial within 14 d, paid within 28 d, active in week 2 and week 4 |
| `private.funnel_export(weeks)` | JSON | the three above in one document, for the weekly export |
| `private.group_links_weekly` | ISO week | links made, answers, three and four people in one link, own links after an answer; `three_answers_per_link` and `own_links_per_answer`. Upper bounds: two people of a group can each put the same answers together (WCW-263) |
| older, still valid | | `together_funnel`, `signup_funnel`, `channel_funnel`, `app_funnel`, `loop_metrics`, `space_retention`, `plan_intent_funnel`, `pro_moments`, `checkout_by_moment` |

Note: `paid` in `funnel_weekly` and `plan_intent_funnel` counts any new subscription row (trialing
included) or lifetime pass. `app_funnel.paid` counts only a subscription that is past its trial. Use
`space_cohorts.paid_28d` for "paid" in a cohort.

## Weekly export Muse can read

A scheduled GitHub Action in the private brain repo (`.github/workflows/funnel-export.yml`, on
since Plamen's yes 2026-12-20) runs `select private.funnel_export(8)` in a read-only transaction with
the existing `SUPABASE_DB_URL` secret (the nightly backup already uses it), and commits
`06-Reports/Funnel/<YYYY>-W<ww>.json` + `.md` every Monday 07:00 Prague. Counts only, small cells
merged. Sample with dummy data: `docs/funnel/sample-export.md`.

## Notification types (WCW-203)

Separate table `private.notify_counts` (day, type, what, n), types = the switches on the
Notifications page (`plans`, `polls`, `whos_in`, `tasks`, `groceries`, `together`).

| what | counted by | when |
|---|---|---|
| sent | push-send | a notification reached at least one device (one per type in it) |
| capped | push-send | the person's own "At most N a day" cut an urgent alert |
| open | app (`public.count_notify`, signed in, FUNNEL_COUNT_ON) | app opened from an alert (link tag `wcwn=`, stripped from the address) |
| action | app | a plan, vote, answer or to-do within 15 min of that open |
| optout / optin | app | a type switched off or on (also the one-tap mute and its Undo) |

View: `select * from private.notify_weekly order by week desc, type;` (open_rate, action_rate,
optout_rate per type). Kill rule (Muse item 12): action_rate < 0.10 or an opt-out spike → that
type off by default or redesigned.

## Adding a step

1. Add it to `TOGETHER_STEPS` (`src/lib/domain/togetherSteps.ts`) and a new migration that extends
   the check list and `count_together_step` (copy the latest; the test reads the newest file).
2. If it is new kind of counting, put it behind a switch with its privacy paragraph.
3. Add a row here and, if it belongs in the funnel, a column in `funnel_weekly`.
4. Never send a name, title, free text, time, id, URL or size. Kill rule (Muse): any privacy
   complaint or identifiable data → aggregate further or remove the step.
