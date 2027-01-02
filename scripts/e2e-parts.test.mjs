// WCW-232: GitHub runs the browser suites in parts side by side. Every suite has to run in exactly one of
// them, also one that was added later and nobody has timed, and no part may be much longer than the others.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPart, SECONDS, shareOut } from "./lib/parts.mjs";
import { HIDDEN, SHIPPED } from "./lib/shipped.mjs";

/** The suites scripts/e2e.mjs would run, in order. */
const suites = (part, ...more) => {
  const r = spawnSync(process.execPath, ["scripts/e2e.mjs", "--list", ...more], { encoding: "utf8", timeout: 10_000, env: { ...process.env, E2E_PART: part ?? "" } });
  return { code: r.status, says: r.stderr, list: r.stdout.split("\n").filter((l) => l.startsWith("e2e/")) };
};
const all = suites().list;
const seconds = (list) => list.reduce((n, s) => n + (SECONDS[s] ?? 30), 0);

describe("browser suites in parts", () => {
  it("without a part, all of them run", () => {
    expect(all.length).toBeGreaterThan(50);
    expect(new Set(all).size).toBe(all.length);
  });

  it.each([2, 3, 4])("in %i parts every suite runs exactly once", (n) => {
    const parts = Array.from({ length: n }, (_, i) => suites(`app ${i + 1}/${n}`).list);
    expect(parts.flat().sort()).toEqual([...all].sort());
  });

  it("four parts take about as long as each other", () => {
    const took = [1, 2, 3, 4].map((i) => seconds(suites(`${i}/4`).list));
    expect(Math.max(...took)).toBeLessThan(1.15 * (seconds(all) / 4));
  });

  it("a feature is looked for where it must not show: while it isn't on for visitors, and with --off when it is", () => {
    const on = ([, , , name]) => name in SHIPPED, file = ([, f]) => f;
    expect(suites("", "--off").list).toEqual([...HIDDEN.filter(on).map(file), "e2e/log-streak.cjs"]);
    expect(all.filter((f) => HIDDEN.some((h) => file(h) === f))).toEqual(HIDDEN.filter((h) => !on(h)).map(file));
  });

  it("suites nobody has timed are shared out too, the same way on every machine", () => {
    const later = ["e2e/new-a.cjs", "e2e/new-b.cjs", "e2e/new-c.cjs", "e2e/new-d.cjs"];
    const here = shareOut(3), there = shareOut(3);
    const parts = later.map(here);
    expect(later.map(there)).toEqual(parts);
    expect(new Set(parts).size).toBe(3);
  });

  it("a part that can't be read, or that isn't there, stops instead of running nothing", () => {
    for (const wrong of ["app", "0/3", "4/3", "1/0", "x1/3"]) {
      expect(() => readPart(wrong), wrong).toThrow(/E2E_PART/);
      expect(suites(wrong).code, wrong).not.toBe(0);
    }
    expect(readPart("app 2/3")).toEqual({ part: 2, parts: 3 });
    expect(readPart("")).toEqual({ part: 1, parts: 1 });
  });

  // e2e/poll-suggest.cjs was written on 16 December and no runner started it until 2 January (WCW-270).
  it("every suite is started by a runner", () => {
    const helpers = ["names-only.cjs", "offline-ready.cjs", "quiet-guide.cjs", "serve.cjs"]; // other suites load these
    const runners = readdirSync("scripts").filter((f) => /^e2e.*\.(mjs|sh)$/.test(f)).map((f) =>
      readFileSync(`scripts/${f}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*(#|\/\/).*$/gm, "")).join("\n");
    const named = (f) => runners.includes(`"e2e/${f}"`) || new RegExp(`[ :-]${f.replace(".cjs", "")}[ }]`).test(/\$\{@:-[^}]+\}/.exec(runners)?.[0] ?? "");
    const left = readdirSync("e2e").filter((f) => f.endsWith(".cjs") && !helpers.includes(f) && !named(f));
    expect(left, "start these in scripts/e2e*.mjs").toEqual([]);
  });
});
