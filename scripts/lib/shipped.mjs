/**
 * The features that came on by a switch and that every visitor has (WCW-270). `npm run build:release` turns them on,
 * so a build made here, and the one most browser tests run on, is what visitors get.
 * release.yml says the same (`vars.X || 'beta'`); scripts/release-switches.test.mjs fails when the two differ.
 * To build without one: set it to "off".
 */
export const SHIPPED = {
  NEXT_PUBLIC_DROP_IT_IN: "beta", // WCW-259, since 0.8.0
  NEXT_PUBLIC_LOW_BATTERY: "beta", // WCW-260, since 0.9.0
  NEXT_PUBLIC_TOGETHER_SCORE: "beta", // WCW-261, since 0.9.0
  NEXT_PUBLIC_COSTS_TOGETHER: "beta", // WCW-217, since 0.9.0
};

/** Suites that check a feature is nowhere to be seen when its switch is off: [what, suite, its variable, the switch]. */
export const HIDDEN = [
  ["WeCanEat", "e2e/meals.cjs", "MEALS_OFF", "NEXT_PUBLIC_WECANEAT"],
  ["Drop it in", "e2e/drop.cjs", "DROP_OFF", "NEXT_PUBLIC_DROP_IT_IN"],
  ["Take it easy", "e2e/low-battery.cjs", "LOW_OFF", "NEXT_PUBLIC_LOW_BATTERY"],
  ["Today together", "e2e/day-together.cjs", "DAY_OFF", "NEXT_PUBLIC_TOGETHER_SCORE"],
  ["The picture of a week", "e2e/week-picture.cjs", "WEEK_OFF", "NEXT_PUBLIC_WEEK_PICTURE"],
];
