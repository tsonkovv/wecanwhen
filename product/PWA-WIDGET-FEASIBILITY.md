# Countdown / next-together widget: feasibility (WCW-205, Muse queue item 14)

Status: report only. Nothing native is built, nothing is bought. Building any native option
needs Plamen's yes (spending, App Store / Play listing, new public surface).

## What people would get

A Home Screen (or Lock Screen) tile that says, without opening the app:
"Next evening together · Tomorrow · Tue 22 Dec, 19:00" (the same line as Today's countdown,
`src/lib/countdown.ts`), tap → `/app`.

## The hard facts

| Platform | Can a web app (PWA) show a Home Screen widget? | What it would take |
| --- | --- | --- |
| iPhone / iPad | **No.** Widgets are WidgetKit, native only. | A native wrapper app (e.g. Capacitor around the existing site) + a WidgetKit extension in Swift, App Store listing and review. |
| Android | **No.** Installed web apps get icon, shortcuts and a notification dot, not widgets. | A wrapper (Trusted Web Activity via Bubblewrap/PWABuilder) + a native widget (Kotlin, Glance/AppWidget), Play Store listing. |
| Windows 11 | **Yes, in Edge**, via the manifest `widgets` member (Adaptive Cards template, updated from the service worker with `self.widgets.updateByTag`). Shows in the Windows Widgets Board. | ~1-2 days: manifest entry, card template, service-worker events. Reach: Windows + Edge installs only (our users are mostly phones). |
| macOS | No for web apps. | Native only. |

Sources: Microsoft Edge PWA widgets docs (learn.microsoft.com/microsoft-edge/progressive-web-apps/how-to/widgets),
web.dev "Learn PWA: enhancements" (shortcuts), WebKit "Badging for Home Screen Web Apps" (iOS 16.4),
Chrome "Badging API" docs. Checked 2026-12-21.

## The data problem (applies to every native option)

Plans and free times live **on the device** (local-first, `src/lib/store.ts`) and sync only for
signed-in people. A native widget runs outside the web view, so it cannot read the web app's
storage. Two ways:
1. The wrapper's web view writes "next together" (one line, a time) into shared app storage
   (iOS App Group / Android SharedPreferences) each time Today renders. Works offline, but only
   updates when the app was opened.
2. The widget asks the server. Needs sign-in and a new read endpoint; nothing for guests.

Option 1 is the one to build if a widget is ever built.

## Cost and effort (estimates, not quotes)

| Option | Money | Build | Ongoing |
| --- | --- | --- | --- |
| A. No widget: what shipped in this PR (install after the aha, offline Today, app shortcuts already in the manifest) | €0 | done | none |
| B. Icon badge as a "widget-lite": number of days to the next time together on the Home Screen icon (Badging API) | €0 | ~0.5 day | Works on iPhone Home Screen app (iOS 16.4+) **only with alerts allowed**, and installed Chrome/Edge on computers. Android shows a dot, no number. Risk: a number on an icon reads as "unread", may confuse. |
| C. Windows 11 widget (Edge) | €0 | 1-2 days | Tiny audience; keep for later. |
| D. Android wrapper + widget | Google Play developer account (one-time fee, check current price) | 4-6 days | Play listing, store policy, updates on every release. |
| E. iPhone wrapper + WidgetKit widget | Apple Developer Program (yearly fee, check current price) + a Mac for builds | 6-10 days | App Store review (wrapper apps risk rejection under the "minimum functionality" rule unless the native part does real work), yearly renewal, updates on every release. |

## Recommendation

Keep the PWA (A) and measure first, as the queue's kill rule says: if the installed base is tiny or
installed devices don't come back more in week 4 (`private.install_weekly`, w4_back_installed vs
w4_back_browser), park the widget. Revisit D/E only when installs are a meaningful share of weekly
actives and the week-4 gap is real. B is the only zero-cost step that gets something onto the icon;
it needs Plamen's yes because it uses the alerts permission and changes what the icon shows.

## Plamen decision needed

1. Native widget (D or E, spending + store listing): **not now** recommended. Yes / no.
2. Icon badge countdown (B, €0): try it behind a switch? Yes / no.
