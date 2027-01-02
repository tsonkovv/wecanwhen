// The browser tests and the shipped site are built in different places (browser-tests.yml, release.yml). What visitors
// have has to be what was tested: a feature that came on by a switch must be on in the builds with accounts and with
// Pro too (WCW-270), and the live project's keys must never reach a test build (WCW-259).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HIDDEN, SHIPPED } from "./lib/shipped.mjs";

const read = (file) => readFileSync(`.github/workflows/${file}`, "utf8");
/** The text of one job. */
const job = (file, name) => {
  const text = read(file).split(/\n(?= {2}[\w-]+:\n)/).find((j) => j.startsWith(`  ${name}:`));
  if (!text) throw new Error(`no job "${name}" in ${file}`);
  return text;
};
/** NEXT_PUBLIC_ switches under an `env:` at this depth. */
const switches = (text, depth) =>
  Object.fromEntries([...text.matchAll(new RegExp(`^ {${depth}}(NEXT_PUBLIC_\\w+): (.*)$`, "gm"))].map(([, k, v]) => [k, v.replace(/ +#.*$/, "").replaceAll('"', "")]));
/** The switches of the step in browser-tests.yml that runs this. */
const step = (words) => {
  const s = job("browser-tests.yml", "part").split(/\n {6}- /).find((x) => x.includes(words));
  if (!s) throw new Error(`no step runs "${words}" in browser-tests.yml`);
  return switches(s, 10);
};
const shipped = switches(job("release.yml", "verify"), 6);
/** Features that are on for visitors, or would be as soon as a repository variable says so. */
const FEATURES = Object.keys(step("node scripts/e2e-meals.mjs"));

describe("what is tested is what visitors get", () => {
  it("pull requests and releases run the same file, and nothing is published before all of it is green", () => {
    for (const file of ["ci.yml", "release.yml"]) expect(job(file, "browser"), file).toContain("uses: ./.github/workflows/browser-tests.yml\n");
    expect(job("release.yml", "publish")).toMatch(/needs: \[prepare, verify, browser\]/);
    expect(job("ci.yml", "e2e")).toContain("needs: browser");
  });

  it("npm run build:release has the features release.yml ships, no more and no fewer", () => {
    expect(FEATURES.length).toBeGreaterThan(4);
    expect(Object.keys(SHIPPED).sort()).toEqual(FEATURES.filter((f) => shipped[f] === `\${{ vars.${f} || 'beta' }}`).sort());
    expect(Object.values(SHIPPED).every((v) => v === "beta")).toBe(true);
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["build:release"]).toMatch(/^node scripts\/shipped\.mjs next build && /);
    // The on-device build leaves them alone.
    expect(Object.keys(step("npm run e2e")).filter((k) => FEATURES.includes(k))).toEqual([]);
  });

  it("a switch that is set wins, also when it is set to nothing, and --off turns all of them off", () => {
    const says = (args, env) => JSON.parse(spawnSync(process.execPath, ["scripts/shipped.mjs", ...args, process.execPath, "-p", "JSON.stringify(process.env)"], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } }).stdout);
    const [first, second, ...others] = Object.keys(SHIPPED);
    const some = says([], { [first]: "off", [second]: "" });
    expect([some[first], some[second]]).toEqual(["off", ""]);
    for (const f of others) expect(some[f], f).toBe("beta");
    const off = says(["--off"], { [first]: "beta" });
    for (const f of Object.keys(SHIPPED)) expect(off[f], f).toBe("off");
  });

  it("every feature that can be taken back has a check that it is gone", () => {
    const looksBack = HIDDEN.map(([, , , name]) => name);
    // Costs together changes words in Costs, it has no place of its own to look for.
    expect(Object.keys(SHIPPED).filter((f) => !looksBack.includes(f))).toEqual(["NEXT_PUBLIC_COSTS_TOGETHER"]);
  });

  it.each(["npm run e2e:cloud", "node scripts/e2e-pro.mjs"])("%s has every feature the shipped site has", (run) => {
    const s = step(run);
    for (const f of FEATURES) expect(s[f], f).toBe(shipped[f]);
  });

  it("the suites for the features themselves have all of them on", () => {
    expect(Object.values(step("node scripts/e2e-meals.mjs")).every((v) => v === "beta")).toBe(true);
  });

  it("a release that takes a feature back is tested without it", () => {
    const all = switches(job("browser-tests.yml", "part"), 6);
    for (const back of ["NEXT_PUBLIC_SIMPLIFY", "NEXT_PUBLIC_LANDING_DEMO", "NEXT_PUBLIC_PRO_TRIGGERS", "NEXT_PUBLIC_CALENDAR_IMPORT"]) {
      expect(all[back], back).toBe(shipped[back]);
      expect(all[back], back).toContain(`vars.${back}`);
    }
  });

  it("no test build gets the live project, the live Stripe key or the live PostHog key", () => {
    const text = read("browser-tests.yml");
    for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "STRIPE_PUBLISHABLE_KEY", "POSTHOG_KEY"]) expect(text, key).not.toContain(`vars.NEXT_PUBLIC_${key}`);
    expect(text).not.toContain("secrets.");
  });

  it("the unit tests of a release run without any switch or live key", () => {
    const unit = job("release.yml", "verify").split(/\n {6}- /).find((x) => x.includes("run: npm test"));
    const s = switches(unit, 10);
    for (const k of [...FEATURES, "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_BILLING_ENABLED", "NEXT_PUBLIC_POSTHOG_KEY"]) expect(s, k).toHaveProperty(k, "");
  });
});
