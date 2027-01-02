#!/usr/bin/env node
/**
 * Runs a command with the features visitors have: `node scripts/shipped.mjs next build`.
 * A switch that is set already stays as it is, also when it is set to nothing (GitHub does that for a variable
 * that isn't there). `--off` turns all of them off instead: the way back, tested by `npm run e2e -- --off`.
 */
import { spawn } from "node:child_process";
import { SHIPPED } from "./lib/shipped.mjs";

const args = process.argv.slice(2), off = args[0] === "--off";
if (off) args.shift();
const env = off ? { ...process.env, ...Object.fromEntries(Object.keys(SHIPPED).map((k) => [k, "off"])) } : { ...SHIPPED, ...process.env };
spawn(args[0], args.slice(1), { stdio: "inherit", env, shell: process.platform === "win32" })
  .on("error", (e) => { console.error(`✗ ${args[0] ?? "no command"}: ${e.message}`); process.exit(1); })
  .on("exit", (code) => process.exit(code ?? 1));
