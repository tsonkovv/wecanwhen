#!/usr/bin/env node
/**
 * What only shows with Pro, against one build made with
 *   NEXT_PUBLIC_PRO_PREVIEW=1 npm run build:release
 * (every Pro gate open; release builds never set it): the Budget page and its insights
 * (e2e/budget.cjs, WCW-223), spending by category, spend goals and the page's own order
 * (e2e/spending.cjs, WCW-227), Arrange Today (e2e/today.cjs), the day timeline (e2e/paint.cjs) and
 * what can be read on them in every accent colour and style (e2e/contrast.cjs).
 * The same suites check the locked version in scripts/e2e.mjs.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startServer } from "./serve-static.mjs";

if (!existsSync("out/index.html")) {
  console.error("✗ out/ not found: build it with Pro on first (see header)");
  process.exit(1);
}
const { server, url } = await startServer("out");
const run = (file) => new Promise((ok) => spawn(process.execPath, [file], { stdio: "inherit", env: { ...process.env, BASE_URL: url, PRO_PREVIEW: "1" } }).on("exit", (c) => ok(c ?? 1)));
let failed = 0;
for (const file of ["e2e/budget.cjs", "e2e/spending.cjs", "e2e/today.cjs", "e2e/paint.cjs", "e2e/contrast.cjs"]) {
  console.log(`\n▶ ${file}, with Pro`);
  failed += (await run(file)) ? 1 : 0;
}
server.close();
if (failed) console.error(`\n✗ ${failed} suite(s) failed`);
process.exit(failed ? 1 : 0);
