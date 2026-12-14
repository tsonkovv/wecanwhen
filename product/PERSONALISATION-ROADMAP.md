# Personalisation and "modern feel": findings and roadmap (WCW-034, 2026-12-14)

How this was made: a stranger's walk through the planner on a phone-sized browser (demo data), plus desk research on 18 apps (TimeTree, Cozi, FamilyWall, Howbout, Any.do, Timepage, Fantastical, Notion Calendar, Google Calendar, Structured, Tiimo, Sweepy, Tody, Tricount, Splitwise, Todoist, Between, Paired, Honeydue) and current Apple / Android settings guidance and PWA platform support. Sources are listed at the end.

## What a new user misses today
Before this change, You had three settings: name, currency for new expenses, and Light / Dark / Automatic. Everything else about how the app looks and behaves was fixed:
- **Calendar basics every competitor has:** week always started on Monday; the clock always followed the browser locale. (TimeTree, Any.do, Timepage, Fantastical, Notion Calendar, Google Calendar all offer both.)
- **No way to make it yours:** one accent colour, one text size, no in-app reduce-motion switch, vibration always on.
- **Every module for everyone:** a couple who never split costs still sees Expenses, Polls and Shopping on Today, in Add and in each space. Reviews of OurHome and Cozi call this "busy" and "overly complicated".
- **One fixed home screen:** the app always opens on Today, and Today always shows the same cards (Any.do lets you choose the start screen; Structured and Tiimo let you trim the layout).
- **Not yet built, still missing:** a colour per person, an emoji or cover per space, reminders and notifications (needs Web Push and a server), natural-language quick add, a countdown to the next big date, an end date for repeating chores, an expense overview and CSV export, Czech UI.

## Shipped in this PR (WCW-034, all on the device, no database change)
New **Settings** screen (You → Settings), grouped like phone settings, every change applies at once with a live preview and Undo where it changes the whole app:
- **Appearance:** theme; accent colour (Plum, Ocean, Forest, Coral, Rose, Graphite; each passes WCAG AA in light and dark); text size (Small, Default, Large, Larger: the whole type scale follows); Reduce motion (on top of the phone's own setting, which is always respected); Vibration on or off.
- **Calendar and time:** week starts on Automatic (from the language/region, via `Intl.Locale#getWeekInfo`), Monday, Sunday or Saturday; clock Automatic, 12-hour or 24-hour; a preview line shows the result.
- **Home:** open the app on Today, Calendar, Find time or Spaces; choose which Today cards show (Next shared time, Coming up, To do).
- **Features you use:** switch off Shopping, Polls, Expenses or Notes; they disappear from Today, Add and space tabs. Nothing is deleted and other people still see them.
- **Reset all settings** with Undo.

## Ranked next steps
Ranked by value to users × fit with a local-first PWA × effort.

**Quick wins (days each)**
1. **A colour per person and an emoji per space.** The most praised thing in Cozi and TimeTree; Howbout users resent paying for colours. Needs an optional field on members and spaces (additive on the device; a nullable column and a founder-applied Supabase migration for sync).
2. **Countdown on Today** ("12 days to Rome", anniversaries, birthdays). Cheap, emotional, fits couples (Between, Paired).
3. **Natural-language quick add** ("dinner with Sam fri 7pm"), parsed on the device, nothing sent anywhere.
4. **Default plan length** and **end date for repeating chores** (OurHome complaint).
5. **Expense overview** (this month, by person) and **CSV export**, kept free (top Tricount / Splitwise complaints).
6. **Cancel a plan** (crossed out) instead of deleting it (FamilyWall request).

**Bigger bets (weeks, need the backend or a founder decision)**
7. **Reminders and notifications** with "who gets notified" and quiet hours (Cozi complaint). Needs Web Push and a server; iOS only for installed apps. Local scheduled notifications are not possible in browsers (Notification Triggers was abandoned).
8. **Settings follow your account** across phones once sync is live.
9. **Czech UI** (WCW-005).
10. **Widget substitutes:** app-icon badge for open votes/tasks (installed app, after notification permission), and the existing icon shortcuts.

**Founder decision:** WCW-D50 proposes that personalisation (colours, text size, layout, features on/off) stays free on every plan.

## Sources
Competitors: support.timetreeapp.com/hc/en-us/articles/25232518245273 · apps.apple.com/app/id407108860 (Cozi) · apps.apple.com/app/id1477248221 (Howbout) · support.any.do/account-preferences/ · bonobolabs.com/support/timepage/events/ · flexibits.com/fantastical-ios/help/settings · notion.com/en-gb/help/notion-calendar-settings · support.google.com/calendar/answer/6084644 · help.structured.app/en/articles/354306 · tiimoapp.com/faq/customize-and-add-profiles · apps.apple.com/us/app/id1498897320 (Sweepy) · apps.apple.com/app/id595339588 (Tody) · apps.apple.com/app/id349866256 (Tricount) · apps.apple.com/gb/app/id458023433 (Splitwise) · justuseapp.com reviews of TimeTree, FamilyWall, OurHome.
Guidance and platform: developer.apple.com/design/human-interface-guidelines/settings · developer.android.com/design/ui/mobile/guides/patterns/settings · caniuse.com/mdn-javascript_builtins_intl_locale_getweekinfo · caniuse.com/mdn-api_navigator_vibrate · webkit.org/blog/14112/badging-for-home-screen-web-apps/ · webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ · developer.chrome.com/docs/web-platform/notification-triggers · web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available
