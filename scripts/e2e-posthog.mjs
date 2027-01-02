#!/usr/bin/env node
/**
 * PostHog EU, on (WCW-193): runs e2e/posthog.cjs against a preview build that carries a dummy key.
 * Build it with
 *   NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test \
 *   NEXT_PUBLIC_POSTHOG_PREVIEW=1 NEXT_PUBLIC_POSTHOG_KEY=phc_e2eDummyKey0000 npm run build:release
 * PostHog and Supabase are intercepted: nothing reaches a real project.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startServer } from "./serve-static.mjs";

if (!existsSync("out/index.html")) {
  console.error("✗ out/ not found: build the PostHog preview first (see header)");
  process.exit(1);
}
const { server, url } = await startServer("out");
const code = await new Promise((ok) =>
  spawn(process.execPath, ["e2e/posthog.cjs"], { stdio: "inherit", env: { ...process.env, BASE_URL: url, NEXT_PUBLIC_POSTHOG_PREVIEW: "1" } }).on("exit", (c) => ok(c ?? 1)),
);
server.close();
process.exit(code);
