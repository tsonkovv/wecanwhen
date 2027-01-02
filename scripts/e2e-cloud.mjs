#!/usr/bin/env node
/**
 * Account suites against a cloud-configured static build in out/. Build it with
 *   NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test
 *   NEXT_PUBLIC_BILLING_ENABLED=true NEXT_PUBLIC_PRO_EXPERIMENT=true npm run build:release
 * Each suite intercepts Supabase and Stripe: no real project, account or payment is used.
 * `npm run e2e` covers the on-device build; this covers what only exists with accounts on
 * (sign-up first run, sign-in, joining, account data, Pro purchase, photo of the day, voting from a poll link,
 * notification choices, the app open in two windows, answers to a plan, invites).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { startServer } from "./serve-static.mjs";

if (!existsSync("out/index.html")) {
  console.error("✗ out/ not found: build it cloud-configured first (see header)");
  process.exit(1);
}
const { server, url: base } = await startServer("out");
const run = (file) =>
  new Promise((ok) => spawn(process.execPath, [file], { stdio: "inherit", env: { ...process.env, BASE_URL: base } }).on("exit", (code) => ok(code ?? 1)));
let failed = 0;
for (const [name, file] of [
  ["sign-up first run", "e2e/signup.cjs"],
  ["sign-in", "e2e/account.cjs"],
  ["joining by invite", "e2e/join.cjs"],
  ["account data", "e2e/privacy.cjs"],
  ["Pro purchase", "e2e/billing.cjs"],
  ["Pro page: the question, the free week and one price on the first screen", "e2e/pro-page.cjs"],
  ["photo of the day", "e2e/photos.cjs"],
  ["Pro at the right moments (WCW-D93, rollback build only)", "e2e/pro-moments.cjs"],
  ["Pro offers after the aha", "e2e/pro-triggers.cjs"],
  ["third shared space: Pro offer and limit-hit count", "e2e/space-cap.cjs"],
  ["voting from a poll link", "e2e/guest-vote.cjs"],
  ["Gift Pro", "e2e/gift.cjs"],
  ["gifted Pro ending and ended notes", "e2e/gift-moments.cjs"],
  ["plan kept from pricing to checkout", "e2e/plan-intent.cjs"],
  ["launch smoke EN/CS: homepage → link → partner → overlap → plan → keep → sign-up (stops before payment)", "e2e/smoke-funnel.cjs"],
  ["full-funnel counters", "e2e/funnel.cjs"],
  ["PostHog EU, consent first (off build: nothing loads)", "e2e/posthog.cjs"],
  ["profile pictures: free set, night prints with Pro", "e2e/avatars.cjs"],
  ["notification preference centre: follow my sleep, at most, one-tap mute, per-type counts", "e2e/notify-centre.cjs"],
  ["two windows on one device: nothing gets lost, everything goes up once", "e2e/two-windows.cjs"],
  ["a week kept from a free-time link while signed in; the name and the code step at sign-up", "e2e/keep-linked.cjs"],
  ["everybody answers for themselves; the plan's card, seen before it is sent", "e2e/own-answers.cjs"],
  ["“Did it happen?” while nobody has joined yet: kept count, no guilt + new time (WCW-159)", "e2e/kept.cjs"],
  ["weeks in a row while nobody has joined yet: covered week, milestone, thanks, EN/CS (WCW-199)", "e2e/streak.cjs"],
  ["inviting somebody: one way to do it, the invitation, its preview in the chat", "e2e/invite.cjs"],
]) {
  // WCW-189: with the contextual triggers on (the default) the D93 welcome/open sheets are off;
  // pro-moments.cjs checks the rollback build (NEXT_PUBLIC_PRO_TRIGGERS=off), pro-triggers.cjs the default.
  const triggersOff = ["off", "0", "false"].includes((process.env.NEXT_PUBLIC_PRO_TRIGGERS ?? "").trim().toLowerCase());
  if ((file === "e2e/pro-moments.cjs" && !triggersOff) || ((file === "e2e/pro-triggers.cjs" || file === "e2e/space-cap.cjs") && triggersOff)) {
    console.log(`\n▶ ${name}: skipped, not this build (NEXT_PUBLIC_PRO_TRIGGERS)`);
    continue;
  }
  // Gift Pro exists only in a build made with NEXT_PUBLIC_GIFTS=true (CI sets it; the
  // release keeps gifts off until the founder switches them on, WCW-D100).
  if (file === "e2e/gift.cjs" && process.env.NEXT_PUBLIC_GIFTS !== "true") {
    console.log(`\n▶ ${name}: skipped, gifts are off in this build (NEXT_PUBLIC_GIFTS)`);
    continue;
  }
  console.log(`\n▶ ${name}`);
  failed += (await run(file)) ? 1 : 0;
}
server.close();
console.log(failed ? `\n✗ ${failed} account e2e suite(s) failed` : "\n✓ account e2e suites passed");
process.exit(failed ? 1 : 0);
