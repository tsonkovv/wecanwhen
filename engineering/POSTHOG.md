# PostHog EU (tool stack Phase 1a, WCW-193, WCW-D115)

Plamen's brief 2026-12-20: PostHog EU account set up by Plamen; seven funnel events, anonymous, consent first,
replay masking, IP off, error PII scrub. No Clarity, no Sentry. **Off** until Plamen's legal yes on the privacy text.

It adds to the first-party counter (engineering/FUNNEL-EVENTS.md), it does not replace it: the counter stays the
number of record for every step; PostHog only joins seven of them per browser so a funnel can be read in people.

## Switches

| Switch | Where | State | Effect |
| --- | --- | --- | --- |
| `POSTHOG_ON` | `src/lib/domain/posthog.ts` | **false** | founder's switch: consent card, events and the privacy paragraphs |
| `NEXT_PUBLIC_POSTHOG_KEY` | build env (release.yml / GitHub variable) | unset | project API key (`phc_…`, public by design). No key = off whatever the switch says |
| `NEXT_PUBLIC_POSTHOG_PREVIEW=1` | build env | unset | preview builds only (e2e, walkthrough): on without the switch, bots not filtered |
| `POSTHOG_REPLAY_ON` | `src/lib/domain/posthog.ts` | false | session replay; if ever on, every text, input, attribute and picture is masked |

Rollback: `POSTHOG_ON = false` + release. The card disappears, nothing loads, the privacy page goes back.

## Events

| PostHog event | From | When |
| --- | --- | --- |
| `visitor_landing` | counter step `visit` | first page of a tab |
| `link_created` | `link_made` | Free Together link made |
| `partner_answered` | `answered` | recipient sends free times |
| `overlap_shown` | `overlap_shown` (Today, once a day) + /t result with an overlap | |
| `plan_created` | `plan_made` | every new plan |
| `signup_started` | sign-up screen shown (`Onboarding.tsx`, PostHog only) | since Simplify most people reach sign-up from Free Together or pricing, so `signup_cta` (landing button) would miss them |
| `checkout_started` | `checkout_view` | summary before payment shown |

Properties (all fixed lists, worked out on the device): `surface` (landing, t, app, pricing, intent_page, vote,
legal, other), `lang`, `device`, `channel`, `medium`, `campaign`, `app_version`. `$current_url`/`$pathname` are
rewritten to the surface path (`https://wecanwhen.app/t`), so the #fragment with names never leaves.
`$process_person_profile: false`, `$geoip_disable: true`. Errors (`$exception`): uncaught errors and rejections only,
type + scrubbed message + file/function/line, no source lines or variables. Everything else is dropped in
`before_send` (`scrubEvent`): pageviews, autocapture, identify, `$set`, referrer, screen size, user agent string.

## Privacy and loading

- Nothing is downloaded or sent before "Yes" on the card. Events of the page wait in memory and are dropped on "No".
- The card never covers the partner's 10-second answer on /t (`holdConsent`); it shows on the result.
- `posthog-js` is bundled (lazy chunk), `disable_external_dependency_loading`: no script from PostHog's hosts.
  CSP only adds `connect-src https://eu.i.posthog.com`.
- No flags, surveys, experiments, heatmaps, dead clicks, performance, replay. `person_profiles: 'never'`.
- `request_batching: false`: each event goes at once, so none is lost on a page change.
- Choice key `wcw-analytics` (yes/no). After yes PostHog keeps `ph_*` keys in localStorage; "No" or "Turn
  analytics off" on /privacy removes them.

## Plamen's steps before switching on (PostHog project settings, EU)

1. Project settings → **Discard client IP data: ON** (PostHog has no client-side switch; the code also sends
   `$geoip_disable`).
2. Project settings → Session replay **off**, Autocapture **off**, Heatmaps **off**, Surveys **off** (the code ignores
   them anyway; off in settings keeps the remote config quiet).
3. Accept PostHog's DPA (Organization → Billing/Legal) and set data retention.
4. Put the project API key (`phc_…`) in the GitHub variable `NEXT_PUBLIC_POSTHOG_KEY` used by release.yml.
5. Legal yes on the privacy text (`product/PRIVACY-DIFF-POSTHOG.md`), then a PR sets `POSTHOG_ON = true`.

## Tests

- `src/lib/domain/posthog.test.ts`: mapping, surfaces, allow-list, URL rewrite, dropped events, error scrub.
- `e2e/posthog.cjs`: off build = no card, no request. Preview build = EN + CS smoke homepage → /t → partner → overlap →
  plan → sign-up screen (stops before the code), nothing before consent, only allow-listed properties, no names or
  fragments in any payload, "No" sends nothing, "off" removes storage, error report scrubbed.
