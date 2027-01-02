#!/usr/bin/env node
/**
 * The betas, on: runs e2e/meals.cjs (WCW-212), e2e/costs-together.cjs (WCW-217), e2e/receipt.cjs (WCW-228), e2e/split.cjs (WCW-244), e2e/drop.cjs (WCW-259), e2e/low-battery.cjs (WCW-260) and e2e/day-together.cjs (WCW-261, with Today and the Sunday minute as they are with it: e2e/today.cjs, e2e/sunday.cjs) and e2e/week-picture.cjs (WCW-262) against one build made with
 *   NEXT_PUBLIC_WECANEAT=beta NEXT_PUBLIC_COSTS_TOGETHER=beta NEXT_PUBLIC_DROP_IT_IN=beta NEXT_PUBLIC_LOW_BATTERY=beta NEXT_PUBLIC_TOGETHER_SCORE=beta NEXT_PUBLIC_WEEK_PICTURE=beta npm run build:release
 * The normal build is checked with MEALS_OFF=1, DROP_OFF=1, LOW_OFF=1 and DAY_OFF=1 in scripts/e2e.mjs.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startServer } from "./serve-static.mjs";

if (!existsSync("out/index.html")) {
  console.error("✗ out/ not found: build the beta first (see header)");
  process.exit(1);
}
const { server, url } = await startServer("out");
const run = (file) => new Promise((ok) => spawn(process.execPath, [file], { stdio: "inherit", env: { ...process.env, BASE_URL: url } }).on("exit", (c) => ok(c ?? 1)));
let failed = 0;
for (const file of [
  "e2e/meals.cjs", "e2e/costs-together.cjs", "e2e/receipt.cjs", "e2e/split.cjs", "e2e/drop.cjs", "e2e/low-battery.cjs",
  "e2e/day-together.cjs", "e2e/today.cjs", "e2e/sunday.cjs", "e2e/week-picture.cjs",
]) {
  console.log(`\n▶ ${file}, with every beta on`);
  failed += (await run(file)) ? 1 : 0; // all of them, so that one red suite doesn't hide the next
}
server.close();
console.log(failed ? `\n✗ ${failed} beta suite(s) failed` : "\n✓ beta suites passed");
process.exit(failed ? 1 : 0);
