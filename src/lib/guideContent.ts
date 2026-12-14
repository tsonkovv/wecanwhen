import type { GuideStep, ReleaseNote } from "./domain/guide";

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
