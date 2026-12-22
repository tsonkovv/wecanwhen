#!/usr/bin/env node
/**
 * WeCanEat beta, on (WCW-212): runs e2e/meals.cjs against a build made with
 *   NEXT_PUBLIC_WECANEAT=beta npm run build:release
 * The normal build is checked with MEALS_OFF=1 in scripts/e2e.mjs.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startServer } from "./serve-static.mjs";

if (!existsSync("out/index.html")) {
  console.error("✗ out/ not found: build the beta first (see header)");
  process.exit(1);
}
const { server, url } = await startServer("out");
const code = await new Promise((ok) => spawn(process.execPath, ["e2e/meals.cjs"], { stdio: "inherit", env: { ...process.env, BASE_URL: url } }).on("exit", (c) => ok(c ?? 1)));
server.close();
process.exit(code);
