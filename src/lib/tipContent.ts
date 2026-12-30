import { DROP_IT_IN } from "./domain/dropFlag";
import { LOW_BATTERY } from "./domain/lowBatteryFlag";
import { TOGETHER_SCORE } from "./domain/scoreFlag";
import { msg } from "./i18n/msg";
import type { StartStepId, TipDef } from "./domain/tips";
import type { IconName } from "@/components/Icon";

/**
 * Tips for hidden features (WCW-106). Rule (engineering/TIPS.md): a feature you
 * can't see until you know it (a gesture, a typed shortcut, a hold) ships with
 * its tip here, and calls `tipDone(id)` from "@/lib/tips" when it is used.
 *
 * Writing a tip:
 *  - `at` points at the thing itself (a CSS selector; add a `data-tip="…"`
 *    attribute if nothing stable exists). The tip waits until it is on screen.
 *  - Title: the action, a few words. Body: one sentence on what happens.
 *    `done`: one short line said when they do it. Text goes through msg()
 *    here and tr() where shown, like every UI string.
 *  - A tip for one screen (`on`) names it in `place`, for the list on the Tips page.
 *  - Order is priority: earlier tips show first, one at a time, at most one
 *    every 90 seconds. `after` holds a tip back until another was shown.
 *
 * GOOD_TO_KNOW is the second half of the Tips page: features that are visible
 * but easy to miss, as a row that opens them. No automatic bubble.
 */
export const TIPS: TipDef[] = [
  {
    // WCW-069 step 11: the first thing a new person sees on Today.
    id: "day-tap",
    at: ".week-strip",
    on: "/app",
    place: msg("Today"),
    title: msg("Tap a day"),
    body: msg("Your buttons open for that day. Pick one and it’s marked, so the others see when you’re free."),
    done: msg("Marked. The buttons under your week mark today in one tap."),
    demo: "tap",
  },
  {
    id: "hold",
    at: "[data-hold-key]",
    title: msg("Press and hold an item"),
    body: msg("A menu opens with Edit, Delete and more. The ⋯ button opens it too."),
    bodyMouse: msg("Right-click an item for its menu: Edit, Delete and more. The ⋯ button opens it too."),
    done: msg("That’s it. Every item has this menu."),
    demo: "hold",
  },
  {
    id: "swipe",
    at: "li[data-hold-key]",
    title: msg("Swipe a row"),
    body: msg("Right to left deletes, with Undo. Left to right shows Edit."),
    done: msg("Nice. It works the same on every list."),
    demo: "swipe",
    touchOnly: true,
    after: ["hold"],
  },
  {
    id: "paint-drag",
    at: ".paint-grid",
    on: "/app/paint",
    place: msg("Paint your days"),
    title: msg("Drag across days"),
    body: msg("Pick a button, then drag over a run of days to paint them in one go."),
    done: msg("Painted. Tap a painted day to take it off again."),
    demo: "drag",
  },
  {
    // WCW-223: a category of the budget opens, and so does a month in the bars.
    id: "budget-line",
    at: ".budget-lines .budget-line-open",
    on: "/app/budget",
    place: msg("Budget"),
    title: msg("Tap a category to open it"),
    body: msg("See its months side by side and what was bought in each. The + adds a cost to it."),
    done: msg("Tap a month in there to see what was bought in it."),
    demo: "tap",
  },
  {
    // WCW-227: a spend goal opens too.
    id: "budget-goal",
    at: ".goal-row",
    on: "/app/budget",
    place: msg("Budget"),
    title: msg("Tap a goal to open it"),
    body: msg("See the month run against it, next to a usual month, and how the months before did."),
    done: msg("Tap an earlier month in there to see how that one ran."),
    demo: "tap",
    after: ["budget-line"],
  },
  {
    id: "budget-month",
    at: "[data-testid=\"budget-months\"] .month-bar",
    on: "/app/budget",
    place: msg("Budget"),
    title: msg("Tap a month"),
    body: msg("The whole page turns to it: what it came to, where it went and who paid."),
    done: msg("The arrows at the top do the same."),
    demo: "tap",
    after: ["budget-line"],
  },
  {
    // WCW-224: a month on the string finds its reminder in the list.
    id: "reminder-month",
    at: "button.year-month",
    on: "/app/reminders",
    place: msg("Don’t forget"),
    title: msg("Tap a month"),
    body: msg("What hangs there lights up in the list."),
    done: msg("An outlined label is a later turn of the same thing."),
    demo: "tap",
  },
];

export interface GoodToKnow {
  id: string;
  title: string;
  body: string;
  href: string;
  /** Icon for the row's tile. */
  icon: IconName;
  pro?: boolean;
  /** Only while the app is in English. */
  englishOnly?: boolean;
}

export const GOOD_TO_KNOW: GoodToKnow[] = [
  ...(DROP_IT_IN
    ? [{ id: "drop-in", title: msg("Type it the way you’d say it"), body: msg("In Add, write one line: “Dinner Fri 7pm” is a plan, “cinema or theatre?” a poll, “rent 4500” a cost. Tap another type if it guessed wrong."), href: "/app", icon: "pencil" } satisfies GoodToKnow]
    : [{ id: "quick-line", title: msg("Type it the way you’d say it"), body: msg("In Add, “Bins every Tue” sets the repeat and “Dinner Fri 7pm” the day and time."), href: "/app/add", icon: "pencil", englishOnly: true } satisfies GoodToKnow]),
  ...(LOW_BATTERY ? [{ id: "low-battery", title: msg("Take it easy today"), body: msg("This button on Today moves what can wait and asks for a shorter evening. Nothing changes before your yes, and Undo takes all of it back."), href: "/app", icon: "battery" } satisfies GoodToKnow] : []),
  { id: "polls", title: msg("Polls with hidden votes"), body: msg("Turn on “Hide votes until you vote” when you ask: nobody sees what others picked before choosing. Change a poll later from its menu."), href: "/app/spaces", icon: "poll" },
  { id: "history", title: msg("Who did what"), body: msg("Under a shared list, History shows who added, bought or finished what."), href: "/app/spaces", icon: "clock" },
  { id: "sheets", title: msg("Pull a sheet down to close it"), body: msg("Any sheet that slides up closes with a flick down, until you type in it."), href: "/app", icon: "layers" },
  { id: "receipt", title: msg("A receipt for a split bill"), body: msg("Open a cost you share and tap the paper slip on top: a small picture with the amounts and who pays whom, ready for your chat."), href: "/app/spaces", icon: "share" },
  { id: "arrange", title: msg("Arrange Today"), body: msg("Choose which cards Today shows and in what order."), href: "/app/settings?show=home", icon: "sliders", pro: true },
  { id: "arrange-budget", title: msg("Arrange Budget"), body: msg("Choose which cards Budget shows and in what order: Edit, then “Arrange this page”."), href: "/app/budget", icon: "sliders", pro: true },
  { id: "styles", title: msg("Styles"), body: msg("Give the app a different colour and paper, in light and dark."), href: "/app/settings?show=look", icon: "sun", pro: true },
  { id: "picture", title: msg("Your picture"), body: msg("Pick a drawn animal your spaces will see instead of your initials. Tap a night print to try it on."), href: "/app/settings?show=picture", icon: "paw" },
  ...(TOGETHER_SCORE ? [{ id: "score", title: msg("Your week together"), body: msg("Tap the number in “Today together” to see how it counts, change what you said about a plan, or pause a week."), href: "/app", icon: "calendarCheck" } satisfies GoodToKnow] : []),
  { id: "streak", title: msg("A streak that forgives"), body: msg("Weeks in a row with a plan kept. Miss one week and it waits for you; keep a plan the week after and it carries on. Pause a week from the Sunday minute."), href: "/app", icon: "calendarCheck" },
  { id: "log-streak", title: msg("Six stamps to collect"), ...(TOGETHER_SCORE
    ? { body: msg("Every day you log something prints the next stamp a little further. Tap your streak on your profile to see them all, and the days off you have saved up."), href: "/app/you" }
    : { body: msg("Every day you log something prints the next stamp a little further. Tap your streak on Today to see them all, and the days off you have saved up."), href: "/app" }), icon: "sparkles" },
  { id: "reminders", title: msg("Things easy to forget"), body: msg("Car insurance, a yearly check-up, a passport: write it down once. It stays quiet for months and shows on Today in time."), href: "/app/reminders", icon: "tag" },
  { id: "mute-alert", title: msg("Turn an alert off from the alert"), body: msg("On Android and computers, “Turn these off” under an alert switches that kind off in one tap. Undo is on the screen that opens."), href: "/app/notifications", icon: "bell" },
  { id: "rota-link", title: msg("Fill a link from your rota"), body: msg("On a Free Together link, “From my rota” marks your week from a 2-2-3, 12 h nights or another rota. “See an example first” shows what an overlap looks like."), href: "/t", icon: "repeat" },
  { id: "icon-badge", title: msg("Days to go on the app icon"), body: msg("From the Home Screen app, the icon shows how many days until you’re next together. Switch it off under Notifications."), href: "/app/notifications", icon: "calendarCheck" },
  { id: "month", title: msg("The whole month at once"), body: msg("In Calendar, tap the dates above the days to see the whole month. Tap them again for one week."), href: "/app/calendar", icon: "calendar" },
  { id: "language", title: msg("Language"), body: msg("Pick the language the app speaks, in Settings."), href: "/app/settings?show=language", icon: "book" },
];

/** First steps on the Tips page: what each step says and where it opens. */
export const START_STEPS: Record<StartStepId, { title: string; body: string; href: string; icon: IconName }> = {
  mark: { title: msg("Mark when you’re free"), body: msg("Paint your shifts or mark a few free evenings."), href: "/app/paint", icon: "calendar" },
  invite: { title: msg("Bring someone in"), body: msg("Plans need two. Send an invite from your space."), href: "/app/spaces", icon: "users" },
  plan: { title: msg("Make a plan"), body: msg("Pick a free time you share and turn it into a plan."), href: "/app/find-time", icon: "calendarCheck" },
  list: { title: msg("Start a shared list"), body: msg("Groceries, a chore or a task, for everyone in the space."), href: "/app/spaces", icon: "list" },
};
