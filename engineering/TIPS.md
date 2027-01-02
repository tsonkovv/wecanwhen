# Tips for hidden features (WCW-106)

**Rule:** a feature you can't see until you know it (a gesture, a hold, a drag, a typed
shortcut) ships with its tip in the same PR. Visible-but-easy-to-miss features get a
row in "Good to know" instead. Plamen, 2026-12-15: every hidden and interesting
feature has a way to learn it, and trying it should feel rewarding.

## How a tip behaves
- Shows once per device, the first time its target is fully on screen and the person
  has tapped or scrolled there and then paused (1.5 s). Not over a screen nobody has
  touched yet, and on Paint not before something was painted (WCW-252). One tip at a
  time, at most one every 90 seconds. Never during the tour, an open menu or the hold spotlight.
- It waits while the person has something else to do (WCW-243): on a screen that calls
  `holdConsent()` (`src/lib/posthog.ts`; the People tab, where somebody signs in to invite)
  and while the analytics question is open. Not shown there means not used up: it comes on
  the next screen that has the thing.
- A small card beside the thing, never over it, no scrim: the page stays usable.
  It draws the gesture (TipDemo) and says it in one line. "Got it" or Escape closes it.
- When the person does it, the feature calls `tipDone(id)`. If the tip is open it says
  so with the green "done" moment (and haptic) and leaves. A feature used before its tip
  showed never gets the tip.
- Settings → Tips (`/app/tips`) lists every tip with a practice row (the real hold menu
  and swipe, nothing is deleted), "Good to know" rows that open features, the
  "Show tips as I go" switch and "Show tips again".
- Stored in `localStorage["wcw-tips"]` (seen, tried, lastAt, off). Not synced, not in
  backups: it describes this screen.

## Adding a tip (three lines)
1. An entry in `TIPS` in `src/lib/tipContent.ts`: `id`, `at` (CSS selector of the thing;
   add a `data-tip="…"` attribute when nothing stable exists), `title`, `body`, `done`,
   optional `demo` ("hold" | "swipe" | "type" | "drag" | "tap"), `on` (path prefix) with
   `place` (that screen's name, said before the words on the Tips page), `touchOnly`,
   `englishOnly`, `after` (tip ids that must come first). Words in `msg()`.
2. `tipDone("your-id")` from `@/lib/tips` at the moment the feature is used.
3. Translations for the new strings (engineering/I18N.md), and a line in e2e if the
   gesture is new.

Copy: title is the action in a few words, body one sentence on what happens, `done`
one short line. No emoji, no "Pro tip", no exclamation marks. Don't repeat text the
screen already shows (a form's own description is enough; then no tip).

## Code
`src/lib/domain/tips.ts` (when to show, pure, tested), `src/lib/tips.ts` (device record,
`tipDone`), `src/lib/tipContent.ts` (words), `src/components/app/Tips.tsx` (runner +
card, mounted in the app layout), `TipDemo.tsx`, `tips.css`, `TipsList.tsx` (the page).
Test: `e2e/tips.cjs`. Other suites switch tips off through `e2e/quiet-guide.cjs`.
