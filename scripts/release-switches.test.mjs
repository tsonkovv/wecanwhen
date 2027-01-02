// The release builds each browser suite itself. A beta switched on in CI's build but not in the release's makes the
// release fail half an hour in, and a switch that is on for the shipped site must not reach the plain test builds (WCW-259).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** NEXT_PUBLIC_ switches a step sets, by the words in its `run` line. */
const switches = (file, words) => {
  const steps = readFileSync(`.github/workflows/${file}`, "utf8").split(/\n {6}- /);
  const step = steps.find((s) => s.includes(words));
  if (!step) throw new Error(`no step runs "${words}" in ${file}`);
  return Object.fromEntries([...step.matchAll(/^ {10}(NEXT_PUBLIC_\w+): (.*)$/gm)].map(([, k, v]) => [k, v.replaceAll('"', "")]));
};
const on = (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v));

describe("switches in the release's own test builds", () => {
  it("runs the betas with the same switches as a pull request", () => {
    expect(on(switches("release.yml", "node scripts/e2e-meals.mjs"))).toEqual(on(switches("ci.yml", "node scripts/e2e-meals.mjs")));
  });

  it("turns every beta off by name in the builds that test without it", () => {
    const betas = Object.keys(on(switches("ci.yml", "node scripts/e2e-meals.mjs")));
    for (const run of ["run: npm test", "npm run e2e\n", "npm run e2e:cloud", "node scripts/e2e-pro.mjs", "node scripts/e2e-posthog.mjs"]) {
      const s = switches("release.yml", run);
      for (const b of betas) expect(s, `${run.trim()}: ${b}`).toHaveProperty(b, "");
    }
  });
});
