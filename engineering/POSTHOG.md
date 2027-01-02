# PostHog EU (tool stack Phase 1a, WCW-193, WCW-D115)

Plamen's brief 2026-12-20: PostHog EU account set up by Plamen; seven funnel events, anonymous, consent first,
replay masking, IP off, error PII scrub. No Clarity, no Sentry. Plamen's legal yes 2026-12-20 13:46 UTC (retention 1 year,
"Discard client IP data" ON, DPA signed): `POSTHOG_ON` is **on**, but analytics runs only in a build that carries the key.

It adds to the first-party counter (engineering/FUNNEL-EVENTS.md), it does not replace it: the counter stays the
number of record for every step; PostHog only joins seven of them per browser so a funnel can be read in people.

## Switches

| Switch | Where | State | Effect |
| --- | --- | --- | --- |
| `POSTHOG_ON` | `src/lib/domain/posthog.ts` | **true** (Plamen 2026-12-20) | founder's switch: consent card, events and the privacy paragraphs, only together with a key (`posthogLive`) |
| `NEXT_PUBLIC_POSTHOG_KEY` | GitHub repository variable, read by release.yml for the shipped build only (test builds blank it) | set by Plamen | project API key (`phc_…`, public by design). No key = off whatever the switch says: no card, no script, privacy page without PostHog |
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

## Turning it on (done by Plamen 2026-12-20 except the key)

Done: legal yes on the privacy text, retention 1 year, **Discard client IP data ON**, DPA signed, `POSTHOG_ON = true`.

The key (the only step left), exactly:
1. PostHog (eu.posthog.com) → your project → **Settings → Project → General → Project API key** (starts `phc_`). Copy it.
   It is public by design (it ends up in every visitor's browser); it is not the personal API key.
2. GitHub → `tsonkovv/wecanwhen` → **Settings → Secrets and variables → Actions → Variables tab** (not Secrets) →
   **New repository variable** → Name `NEXT_PUBLIC_POSTHOG_KEY`, Value the `phc_…` key → Add variable.
3. The next Release run builds with it: the consent card appears and the privacy page gains the PostHog paragraphs in
   the same build. Without the variable the release ships exactly as before.
4. Check after release: PostHog → Activity → Live events shows `visitor_landing` after tapping Yes on wecanwhen.app;
   the privacy page shows "Analytics, only with your yes".

Optional in PostHog: Session replay, Autocapture, Heatmaps, Surveys off (the code ignores them anyway).

## Tests

- `src/lib/domain/posthog.test.ts`: mapping, surfaces, allow-list, URL rewrite, dropped events, error scrub.
- `e2e/posthog.cjs`: off build (no key; CI e2e:cloud and every release test build) = no card, no request. CI also runs the on mode (`scripts/e2e-posthog.mjs`). Preview build = EN + CS smoke homepage → /t → partner → overlap →
  plan → sign-up screen (stops before the code), nothing before consent, only allow-listed properties, no names or
  fragments in any payload, "No" sends nothing, "off" removes storage, error report scrubbed.
