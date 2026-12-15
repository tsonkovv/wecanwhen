import type { GuideStep, InstallPlatform, ReleaseNote } from "./domain/guide";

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
 * Targets available today: nav-today, nav-calendar, nav-spaces, nav-you, add,
 * free-together (Find time page).
 */

/** First-run tour: one card per place in the tab bar. `{name}` is the person's first name. */
export const TOUR: GuideStep[] = [
  { title: "Welcome, {name}", body: "Here’s where everything lives. It takes 20 seconds, and you can skip any time." },
  { target: "nav-today", title: "Today", body: "Your day at a glance: the next time you’re all free, what’s coming up and what’s due." },
  { target: "add", title: "Add anything", body: "Plans, tasks, polls, notes and expenses. One tap, from any screen." },
  { target: "nav-calendar", title: "Calendar and Find time", body: "See the week, then mark free and busy to find the hours that work for everyone." },
  { target: "nav-spaces", title: "Your spaces", body: "One for your partner, your home, your friends or a trip. Each keeps its own plans, lists and costs." },
  { target: "nav-you", title: "You", body: "Settings, backups, and this tour whenever you want it again." },
];

/** Last tour card (WCW-048): put the app on the Home Screen. Skipped when already installed. */
export const INSTALL_STEP: GuideStep = {
  install: true,
  title: "Put it on your Home Screen",
  body: "Then it opens like any app, straight into your planner. No app store needed.",
};

/** The real steps for each device. The Install button replaces them where the browser offers its own prompt. */
export const INSTALL_HOW: Record<InstallPlatform, string[]> = {
  ios: [
    "In Safari, tap ⋯ or Share (the square with an arrow).",
    "Tap Share if needed, then Add to Home Screen.",
    "Keep Open as Web App on and tap Add.",
  ],
  "ios-inapp": [
    "Open wecanwhen.app in Safari (this app’s browser can’t install it).",
    "Tap ⋯ or Share, then Add to Home Screen.",
    "Tap Add.",
  ],
  android: [
    "In Chrome, tap the ⋮ menu.",
    "Tap Install app or Add to Home screen.",
  ],
  desktop: ["Click the install icon at the right of the address bar."],
};

/** Newest first. One entry per release with visible changes. */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "0.4.0",
    highlights: [
      { route: "/app/find-time", target: "free-together", title: "Free Together links", body: "Send a link to someone without the app. They tap their free times in the browser and you both see the overlap." },
      { target: "add", title: "Tasks that repeat", body: "“Bins every Tuesday”: a task can repeat and pass to the next person in the space when it’s done." },
      { target: "nav-calendar", title: "Add plans to your calendar", body: "In Calendar, tap the download button next to a plan to save it to Apple, Google or Outlook Calendar." },
      { target: "nav-you", title: "Make it yours", body: "In You → Settings: accent colour, text size, motion, week start and which screen opens first." },
      { target: "nav-you", title: "A quick tour", body: "New here, or curious? Replay the tour and these highlights from You." },
    ],
  },
];
