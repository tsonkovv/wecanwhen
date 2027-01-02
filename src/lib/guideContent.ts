import type { GuideStep, InstallPlatform, ReleaseNote } from "./domain/guide";
import type { InstallBrowser } from "./domain/install";
import { DROP_IT_IN } from "./domain/dropFlag";
import { LOW_BATTERY } from "./domain/lowBatteryFlag";
import { TOGETHER_SCORE } from "./domain/scoreFlag";
import { WEEK_PICTURE } from "./domain/weekPictureFlag";
import { msg } from "./i18n/msg";

/**
 * Words for the highlight tour and the "What's new" cards (WCW-034).
 *
 * Writing release highlights (see engineering/RELEASE-WORKFLOW.md):
 *  1. Add one entry at the top of RELEASE_NOTES with the version you are about to
 *     release. Devices that haven't seen that version show it once after updating.
 *  2. Two to four highlights, only changes people can see. Title: a few words.
 *     Body: one sentence on what they can now do.
 *  3. Point at the change with `target` (a `data-tour="…"` attribute in the UI) and,
 *     if it lives on another page, `route`. If the target isn't on screen the card
 *     is simply centred, so a highlight never breaks.
 * Targets available today: nav-today, nav-calendar, nav-spaces, nav-budget, add,
 * settings, day-together, low-battery and, without Today together, log-streak (Today), share-week (Calendar), free-together (Find time page), year-ahead (Don't forget page),
 * spend-goals (Budget page: the goals, or the card that says what they come with).
 */

/** First-run tour: one card per place in the tab bar. `{name}` is the person's first name. */
export const TOUR: GuideStep[] = [
  { title: msg("Welcome, {name}"), body: msg("Here’s where everything lives. It takes 20 seconds, and you can skip any time.") },
  { target: "nav-today", title: msg("Today"), body: msg("Your day at a glance: the next time you’re all free, what’s coming up and what’s due.") },
  { target: "add", title: msg("Add anything"), body: msg("Plans, tasks, polls, notes and costs. One tap, from any screen.") },
  { target: "nav-calendar", title: msg("Calendar and Find time"), body: msg("See the week, then mark free and busy to find the hours that work for everyone.") },
  { target: "nav-spaces", title: msg("Your spaces"), body: msg("One for your partner, your home, your friends or a trip. Each keeps its own plans, lists and costs.") },
  { target: "nav-budget", title: msg("Budget"), body: msg("What you all spent, who paid for what and, with Pro, a monthly budget to share.") },
  { target: "settings", route: "/app", title: msg("Settings"), body: msg("Your profile, settings and backups, and this tour whenever you want it again.") },
];

/** Last tour card (WCW-048): put the app on the Home Screen. Skipped when already installed. */
export const INSTALL_STEP: GuideStep = {
  install: true,
  title: msg("Put it on your Home Screen"),
  body: msg("Then it opens like any app, straight into your planner. No app store needed."),
};

/** The real steps for each device. The Install button replaces them where the browser offers its own prompt. */
export const INSTALL_HOW: Record<InstallPlatform, string[]> = {
  ios: [
    msg("In Safari, tap ⋯ or Share (the square with an arrow)."),
    msg("Tap Share if needed, then Add to Home Screen."),
    msg("Keep Open as Web App on and tap Add."),
  ],
  "ios-inapp": [
    msg("Open wecanwhen.app in Safari (this app’s browser can’t install it)."),
    msg("Tap ⋯ or Share, then Add to Home Screen."),
    msg("Tap Add."),
  ],
  android: [
    msg("In Chrome, tap the ⋮ menu."),
    msg("Tap Install app or Add to Home screen."),
  ],
  desktop: [msg("Click the install icon at the right of the address bar.")],
};

/**
 * WCW-205: the steps of the browser in hand, so Safari's steps never show in Chrome and the
 * other way round. The Install button replaces them where the browser offers its own prompt.
 */
export const INSTALL_STEPS: Record<InstallBrowser, string[]> = {
  "ios-safari": INSTALL_HOW.ios,
  "ios-chrome": [
    msg("In Chrome, tap Share (the square with an arrow) in the address bar."),
    msg("Scroll down and tap Add to Home Screen."),
    msg("Tap Add."),
  ],
  "ios-edge": [
    msg("In Edge, tap the ⋯ menu, then Share."),
    msg("Tap Add to Home Screen."),
    msg("Tap Add."),
  ],
  "ios-firefox": [
    msg("In Firefox, tap the ☰ menu, then Share."),
    msg("Tap Add to Home Screen."),
    msg("Tap Add."),
  ],
  "ios-inapp": INSTALL_HOW["ios-inapp"],
  "android-chrome": INSTALL_HOW.android,
  "android-samsung": [
    msg("In Samsung Internet, tap the ≡ menu."),
    msg("Tap Add page to, then Home screen."),
  ],
  "android-firefox": [
    msg("In Firefox, tap the ⋮ menu."),
    msg("Tap Add app to Home screen (or Install)."),
  ],
  "android-edge": [
    msg("In Edge, tap the ≡ menu."),
    msg("Tap Add to phone."),
  ],
  "android-inapp": [
    msg("Open wecanwhen.app in Chrome (this app’s browser can’t install it)."),
    msg("In Chrome, tap the ⋮ menu."),
    msg("Tap Install app or Add to Home screen."),
  ],
  "android-other": [
    msg("Open wecanwhen.app in Chrome."),
    msg("In Chrome, tap the ⋮ menu."),
    msg("Tap Install app or Add to Home screen."),
  ],
  "mac-safari": [msg("In Safari, choose File, then Add to Dock.")],
  "desktop-chromium": INSTALL_HOW.desktop,
  "desktop-other": [msg("Open wecanwhen.app in Chrome or Edge, then click the install icon in the address bar.")],
};

/**
 * Newest first. One entry per release with visible changes. Shown through tr(), so a
 * translation in the language files is used when there is one; new notes may stay English.
 */
export const RELEASE_NOTES: ReleaseNote[] = [
  ...(WEEK_PICTURE
    ? [{
        version: "0.10.0",
        highlights: [{ route: "/app/calendar", target: "share-week", company: "named" as const, title: msg("Share your week"), body: msg("When you’re all free, your plans and your shifts, as one picture for your chat or story. It doesn’t say who is busy.") }],
      }]
    : []),
  ...(TOGETHER_SCORE || LOW_BATTERY
    ? [{
        version: "0.9.0",
        highlights: [
          ...(TOGETHER_SCORE ? [{ route: "/app", target: "day-together", company: "joined" as const, title: msg("Today together"), body: msg("Everything shared today is on one card. Tick it off and the week’s points go up for all of you.") }] : []),
          ...(LOW_BATTERY ? [{ route: "/app", target: "low-battery", title: msg("Take it easy today"), body: msg("Tired? See what can wait and ask for a shorter evening. Nothing changes before your yes.") }] : []),
        ],
      }]
    : []),
  ...(DROP_IT_IN
    ? [{
        version: "0.8.0",
        highlights: [
          { target: "add", title: msg("Type it the way you’d say it"), body: msg("Tap Add and write one line: “Pizza Fri?”, “milk” or “rent 4500”. Look at the card, then add it.") },
          { target: "nav-today", title: msg("One tap to answer"), body: msg("Ask about a plan, a task, the shopping or a cost. The others answer on Today: Yes, Change or No.") },
        ],
      }]
    : []),
  {
    version: "0.7.4",
    highlights: [
      { target: "add", feature: "expenses", title: msg("A name is enough to split a bill"), body: msg("Add a cost and tap Split. Nobody else in the space yet? Type a name. They don’t need the app, and you can send them the receipt.") },
      { target: "nav-budget", feature: "expenses", title: msg("Your own budget categories"), body: msg("With Pro, tap New category right where you add a cost. Pick a usual one or use your own words.") },
    ],
  },
  {
    version: "0.7.0",
    highlights: [
      { target: "add", feature: "expenses", title: msg("A receipt for a split bill"), body: msg("Split a cost, then tap Share: a small picture with the amounts and who pays whom, ready for your chat.") },
      { target: "nav-budget", feature: "expenses", title: msg("A category for every cost"), body: msg("With Pro, a cost finds its category by its name, or you pick one. Add to several at once to catch up with the month.") },
      { route: "/app/budget", target: "spend-goals", feature: "expenses", title: msg("Spend goals"), body: msg("With Pro, pick an amount to stay under each month. A graph shows how it is going and how earlier months did.") },
    ],
  },
  {
    version: "0.6.0",
    highlights: [
      { route: "/app", target: "settings", title: msg("Settings are here now"), body: msg("Your profile and every setting open from this button at the top of Today.") },
      { target: "nav-budget", feature: "expenses", title: msg("A page for your budget"), body: msg("Every cost and the total have a page of their own. With Pro also a monthly budget, how months compare and where the money goes.") },
      ...(TOGETHER_SCORE ? [] : [{ route: "/app", target: "log-streak", title: msg("A streak for logging"), body: msg("Add, change or tick off anything and the day counts. There are six stamps to collect.") }]),
      { route: "/app/reminders", target: "year-ahead", title: msg("Things easy to forget"), body: msg("Car insurance, a yearly check-up, a passport: write it down once. It stays quiet for months and shows on Today in time.") },
    ],
  },
  {
    version: "0.4.0",
    highlights: [
      { route: "/app/find-time", target: "free-together", title: "Free Together links", body: "Send a link to someone without the app. They tap their free times in the browser and you both see the overlap." },
      { target: "add", title: "Tasks that repeat", body: "“Bins every Tuesday”: a task can repeat and pass to the next person in the space when it’s done." },
      { target: "nav-calendar", title: "Add plans to your calendar", body: "In Calendar, tap the download button next to a plan to save it to Apple, Google or Outlook Calendar." },
      { route: "/app", target: "settings", title: "Make it yours", body: "In Settings: accent colour, text size, motion, week start and which screen opens first." },
      { route: "/app", target: "settings", title: "A quick tour", body: "New here, or curious? Replay the tour and these highlights from Settings." },
    ],
  },
];
