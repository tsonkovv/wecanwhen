/**
 * Shares the browser suites of scripts/e2e.mjs out over several machines (WCW-232).
 * GitHub runs them in parts side by side, so a pull request waits for one part instead of all of them.
 */

/** Seconds each suite took on GitHub on 2027-01-02; scripts/e2e.mjs prints them after each suite. */
export const SECONDS = {
  "e2e/contrast.cjs": 290, "e2e/small-phone.cjs": 164, "e2e/who-is-here.cjs": 110, "e2e/booked.cjs": 102, "e2e/recover.cjs": 98, "e2e/agreed.cjs": 97,
  "e2e/moments.cjs": 95, "e2e/yours.cjs": 84, "e2e/install-aha.cjs": 81, "e2e/group.cjs": 73, "e2e/guide.cjs": 70, "e2e/site-look.cjs": 67, "e2e/ad-landing.cjs": 65,
  "e2e/receipt.cjs": 60, "e2e/flow.cjs": 56, "e2e/motion-detail.cjs": 53, "e2e/feel.cjs": 52, "e2e/tab-bar.cjs": 48, "e2e/log-streak.cjs": 46, "e2e/loop.cjs": 45,
  "e2e/design-detail.cjs": 44, "e2e/split.cjs": 43, "e2e/swipe-rule.cjs": 40, "e2e/help.cjs": 37, "e2e/streak.cjs": 36, "e2e/calendar-import.cjs": 35,
  "e2e/tips.cjs": 35, "e2e/send-loop.cjs": 34, "e2e/you.cjs": 34, "e2e/costs.cjs": 33, "e2e/glance.cjs": 30, "e2e/update.cjs": 29, "e2e/budget.cjs": 26,
  "e2e/reminders.cjs": 25, "e2e/edit.cjs": 24, "e2e/together.cjs": 22, "e2e/language.cjs": 21, "e2e/install-demo.cjs": 20, "e2e/update-fresh.cjs": 19,
  "e2e/hold-menu.cjs": 18, "e2e/phone-fit.cjs": 18, "e2e/sample-templates.cjs": 16, "e2e/paint.cjs": 15, "e2e/fill.cjs": 14, "e2e/keep-overlap.cjs": 14,
  "e2e/settings.cjs": 14, "e2e/site-languages.cjs": 14, "e2e/sheets.cjs": 13, "e2e/notify.cjs": 12, "e2e/poll-suggest.cjs": 12, "e2e/motion.cjs": 11,
  "e2e/quick.cjs": 11, "e2e/replay.cjs": 11, "e2e/rested.cjs": 11, "e2e/today.cjs": 11, "e2e/first-visit.cjs": 10, "e2e/setup.cjs": 10, "e2e/poll-card.cjs": 8,
  "e2e/recap.cjs": 8, "e2e/recipient.cjs": 8, "e2e/sunday.cjs": 8, "e2e/today-empty.cjs": 8, "e2e/empty-examples.cjs": 7, "e2e/setup-payoff.cjs": 7,
  "e2e/landing-demo.cjs": 5, "e2e/todos.cjs": 5, "e2e/whosin.cjs": 5, "e2e/kept.cjs": 4, "e2e/drop.cjs": 3, "e2e/meals.cjs": 3, "e2e/share-lang.cjs": 3,
  "e2e/week-picture.cjs": 3, "e2e/day-together.cjs": 2, "e2e/low-battery.cjs": 2,
};
/** What a suite counts for that nobody has timed yet. */
const UNKNOWN = 30;

/** "2/4" or "app 2/4" as { part: 2, parts: 4 }; nothing set is all of it; anything else is a mistake and throws. */
export function readPart(text) {
  if (!text) return { part: 1, parts: 1 };
  const [, part, parts] = (/(?:^|\s)(\d+)\/(\d+)$/.exec(text) ?? []).map(Number);
  if (!(part >= 1 && part <= parts)) throw new Error(`E2E_PART is "${text}": write it as 2/3, the second of three parts`);
  return { part, parts };
}

/**
 * Says which part a suite belongs to, from 1. The longest suites are given out first, each to the part
 * with the least to do. A suite that isn't timed goes to the part with the least at that moment, so ask
 * for all suites in the same order on every machine: each of them then runs in exactly one part.
 */
export function shareOut(parts) {
  const load = Array(parts).fill(0), of = {};
  const give = (suite, seconds) => {
    const k = load.indexOf(Math.min(...load));
    load[k] += seconds;
    return (of[suite] = k + 1);
  };
  for (const [suite, seconds] of Object.entries(SECONDS).sort((a, b) => b[1] - a[1])) give(suite, seconds);
  return (suite) => of[suite] ?? give(suite, UNKNOWN);
}
