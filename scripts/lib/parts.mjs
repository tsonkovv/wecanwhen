/**
 * Shares the browser suites of scripts/e2e.mjs out over several machines (WCW-232).
 * GitHub runs them in parts side by side, so a pull request waits for one part instead of all of them.
 */

/** Seconds each suite took on GitHub on 2026-12-25; scripts/e2e.mjs prints them after each suite. */
export const SECONDS = {
  "e2e/contrast.cjs": 292, "e2e/moments.cjs": 76, "e2e/site-look.cjs": 61, "e2e/install-aha.cjs": 59, "e2e/motion-detail.cjs": 54, "e2e/receipt.cjs": 51,
  "e2e/tab-bar.cjs": 51, "e2e/flow.cjs": 47, "e2e/loop.cjs": 45, "e2e/design-detail.cjs": 41, "e2e/swipe-rule.cjs": 40, "e2e/budget.cjs": 39,
  "e2e/help.cjs": 38, "e2e/log-streak.cjs": 35, "e2e/streak.cjs": 35, "e2e/calendar-import.cjs": 32, "e2e/guide.cjs": 30, "e2e/install-demo.cjs": 30,
  "e2e/replay.cjs": 30, "e2e/you.cjs": 27, "e2e/reminders.cjs": 26, "e2e/glance.cjs": 20, "e2e/site-languages.cjs": 19, "e2e/tips.cjs": 19,
  "e2e/edit.cjs": 18, "e2e/feel.cjs": 39, "e2e/phone-fit.cjs": 18, "e2e/costs.cjs": 17, "e2e/hold-menu.cjs": 17, "e2e/sample-templates.cjs": 17, "e2e/fill.cjs": 16,
  "e2e/language.cjs": 16, "e2e/paint.cjs": 15, "e2e/sheets.cjs": 14, "e2e/together.cjs": 14, "e2e/notify.cjs": 11, "e2e/rested.cjs": 11,
  "e2e/settings.cjs": 11, "e2e/today.cjs": 11, "e2e/keep-overlap.cjs": 9, "e2e/quick.cjs": 9, "e2e/recipient.cjs": 9, "e2e/motion.cjs": 8,
  "e2e/recap.cjs": 8, "e2e/setup.cjs": 8, "e2e/sunday.cjs": 8, "e2e/today-empty.cjs": 8, "e2e/update.cjs": 7, "e2e/empty-examples.cjs": 6,
  "e2e/poll-card.cjs": 6, "e2e/setup-payoff.cjs": 6, "e2e/whosin.cjs": 6, "e2e/kept.cjs": 5, "e2e/landing-demo.cjs": 5, "e2e/todos.cjs": 5,
  "e2e/share-lang.cjs": 4, "e2e/drop.cjs": 4, "e2e/meals.cjs": 3,
};
/** What a suite counts for that nobody has timed yet. */
const UNKNOWN = 30;

/** "2/3" or "app 2/3" as { part: 2, parts: 3 }; nothing set is all of it; anything else is a mistake and throws. */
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
