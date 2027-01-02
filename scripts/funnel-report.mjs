#!/usr/bin/env node
/**
 * WCW-186: turns the JSON from `select private.funnel_export(8)` into a short Markdown report
 * Muse (and Plamen) can read on GitHub. Counts only; the export already merges small cells.
 *   node scripts/funnel-report.mjs export.json > report.md
 */
import { readFileSync } from "node:fs";

const src = process.argv[2];
if (!src) {
  console.error("usage: node scripts/funnel-report.mjs <export.json>");
  process.exit(2);
}
const e = JSON.parse(readFileSync(src, "utf8"));
const pct = (v) => (v === null || v === undefined ? "–" : `${Math.round(v * 1000) / 10}%`);
const row = (cells) => `| ${cells.join(" | ")} |`;

const STAGES = [
  ["visits", "Visits"], ["links_made", "Links made"], ["links_opened", "Links opened"], ["partner_answers", "Partner answers"],
  ["overlaps_shown", "Overlaps shown on Today"], ["plans_made", "Plans made"], ["plans_kept", "Plans kept"],
  ["signups_started", "Sign-ups started"], ["signup_codes", "Sign-in codes sent"], ["signups", "Sign-ups"], ["signup_spaces", "First shared spaces"],
  ["shared_spaces", "Shared spaces"], ["pricing_views", "Pricing views"], ["paywall_views", "Paywall views"], ["trials", "Trials"],
  ["checkouts_opened", "Checkouts opened"], ["paid", "Paid"],
];
// A dash, not 0, when an older export does not have the value.
const SIGNUP = new Set(["signups_started", "signup_codes", "signups", "signup_spaces"]);
const EXTRA = [["sunday_shown", "Sunday minute shown"], ["sunday_planned", "Sunday minute → plan"], ["rota_saved", "Rota saved"],
  ["rota_autofilled", "Rota filled ahead"], ["plans_rescued", "Plans rescued"], ["gifts_bought", "Gifts bought"], ["gifts_redeemed", "Gifts redeemed"]];

const weeks = e.funnel.slice().sort((a, b) => (a.week < b.week ? -1 : 1));
const out = [];
out.push(`# WeCanWhen funnel, weekly`, "", `Generated ${e.generated_at} from \`private.funnel_export(${e.weeks})\`. Counts of times a step happened, not people. ISO weeks (Monday, UTC).`, "");
out.push("## Funnel", "", row(["Stage", ...weeks.map((w) => w.week)]), row(["---", ...weeks.map(() => "---:")]));
for (const [k, label] of STAGES) out.push(row([label, ...weeks.map((w) => w[k] ?? (SIGNUP.has(k) ? "–" : 0))]));
out.push(row(["Answer rate", ...weeks.map((w) => pct(w.answer_rate))]));
out.push(row(["Visit → sign-up", ...weeks.map((w) => pct(w.visit_to_signup))]));
out.push(row(["Paid per trial", ...weeks.map((w) => pct(w.paid_per_trial))]), "");
out.push("## Habit and extras", "", row(["Step", ...weeks.map((w) => w.week)]), row(["---", ...weeks.map(() => "---:")]));
for (const [k, label] of EXTRA) out.push(row([label, ...weeks.map((w) => w[k] ?? 0)]));
out.push("");

const last = weeks.at(-1)?.week;
const segs = e.segments.filter((s) => s.week === last);
out.push(`## Segments, week ${last ?? "–"}`, "", "Cells under 5 are merged into “(small)”.", "");
if (segs.length) {
  out.push(row(["Step", "Lang", "Device", "Channel", "Medium", "Campaign", "n"]), row(["---", "---", "---", "---", "---", "---", "---:"]));
  for (const s of segs.sort((a, b) => (a.step === b.step ? b.n - a.n : a.step < b.step ? -1 : 1)))
    out.push(row([s.step, s.lang, s.device, s.channel, s.medium, s.campaign, s.n]));
} else out.push("No segmented counts yet.");
out.push("");

out.push("## Cohorts (shared spaces by week made)", "", row(["Week", "Spaces", "Trial ≤14 d", "Paid ≤28 d", "Active wk 2", "Active wk 4", "Open"]),
  row(["---", "---:", "---:", "---:", "---:", "---:", "---"]));
for (const c of e.cohorts) out.push(row([c.cohort_week, c.spaces, c.trial_14d, c.paid_28d, c.active_week2, c.active_week4, c.still_open ? "yes" : "no"]));
out.push("", "Read with care: under ~100 events a step, a change is not evidence.", "");
process.stdout.write(out.join("\n"));
