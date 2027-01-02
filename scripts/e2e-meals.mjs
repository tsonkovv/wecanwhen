#!/usr/bin/env node
/**
 * The betas, on: runs e2e/meals.cjs (WCW-212), e2e/costs-together.cjs (WCW-217), e2e/receipt.cjs (WCW-228), e2e/split.cjs (WCW-244), e2e/drop.cjs (WCW-259), e2e/low-battery.cjs (WCW-260) and e2e/day-together.cjs (WCW-261, with Today and the Sunday minute as they are with it: e2e/today.cjs, e2e/sunday.cjs), e2e/week-picture.cjs (WCW-262) and e2e/pick-day.cjs (WCW-269) against one build made with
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
const code = (await run("e2e/meals.cjs")) || (await run("e2e/costs-together.cjs")) || (await run("e2e/receipt.cjs")) || (await run("e2e/split.cjs")) || (await run("e2e/drop.cjs")) || (await run("e2e/low-battery.cjs")) || (await run("e2e/day-together.cjs")) || (await run("e2e/today.cjs")) || (await run("e2e/sunday.cjs")) || (await run("e2e/week-picture.cjs")) || (await run("e2e/pick-day.cjs"));
server.close();
process.exit(code);
