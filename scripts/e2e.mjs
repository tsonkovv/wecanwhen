#!/usr/bin/env node
/**
 * Runs the end-to-end suite against the static build in out/, served with the
 * same clean-URL rules as Hostinger (scripts/serve-static.mjs):
 *   1. e2e/flow.cjs    core user journey, offline launch, installed launch
 *   2. e2e/motion.cjs  transitions, tap targets, celebration, reduced motion
 *      e2e/motion-detail.cjs  WCW-219: screens don't fly past, sheets keep their content until they've left, a ticked row waits, one press, weeks turn like pages; reduced motion
 *      e2e/design-detail.cjs  WCW-220: a way back from every screen, menus under their button, controls that look like controls, the next time together in one row, buttons that answer where touched
 *      e2e/feel.cjs  WCW-255: a ticked item flies into the basket and lands in its new row (or at the count), taken back in mid-air it stands on the list again, the pill stretches on its way, Copy link says so itself; reduced motion
 *      e2e/setup-payoff.cjs  a done moment per finished setup step, the card grows into Today; reduced motion cuts
 *      e2e/update-fresh.cjs  WCW-231: opened after a release the app is the new version already: no card on top of What's new, nothing loaded again; two windows: the card as before
 *   3. e2e/update.cjs  PWA update + rollback keep on-device data
 *      e2e/first-visit.cjs  WCW-225: a first visit to a public page caches only the offline page (no app, no analytics); the app is cached once opened and works offline
 *   4. e2e/contrast.cjs text contrast (WCAG AA) in light, system dark and Dark setting
 *      e2e/site-languages.cjs /cs /pl /uk /bg landing, browser-language redirect, hreflang, D86 prices, short page
 *      e2e/agent-pages.cjs  WCW-264: About and Contact in five languages on a phone, light and dark, and the way to them
 *      e2e/page-tools.cjs  WCW-264: the tools a page offers to an AI in the browser: there once, they work, nothing is sent
 *      e2e/ad-landing.cjs  WCW-222: ad tags survive the language redirect; no public page prefetches the app
 *      e2e/site-look.cjs  WCW-221: the app's sky on every page outside it, first screen, lime only for shared time, three plans at a glance, drawings that play once, 320 px in five languages
 *      e2e/landing-demo.cjs  P0-3 homepage demo: sealed partner, reveal, best bet, one CTA, A/B arms, Czech 320 px
 *   5. e2e/together.cjs Free Together link: sender, guest, card, plan, keep as a space
 *      e2e/send-loop.cjs  WCW-239: Send on the screen at once, the answer sent back first, the sender's other browser, 320 px in five languages
 *      e2e/recipient.cjs  P0-1: /t before scripts + link preview tags, answer/result phone+desktop, status card + extend
 *      e2e/sample-templates.cjs  WCW-204: example overlap, From my rota templates, ideas search (EN + CS, 320 px, dark)
 *      e2e/keep-overlap.cjs  Keep it in WeCanWhen keeps the result's overlap and best bet in Find time (sender + partner, EN + CS)
 *      e2e/share-lang.cjs    WCW-211: links and previews in the sender's language (/cs/t …), offline and 404 pages in Czech
 *      e2e/yours.cjs         WCW-252: an answered link opens to its answer, one dark button at a time, kept again in the same space, its hours and idea carried on
 *      e2e/group.cjs         WCW-263: a group's answers in one link after a tap, times filled in for whoever answered, a link of one's own, a preview per kind of link in five languages
 *   6. e2e/guide.cjs   first-run tour and What's new: spotlight, skip, replay, updates, 320 px in five languages
 *   7. e2e/settings.cjs Settings: accent, text size, motion, clock, week start, features, start screen
 *      e2e/you.cjs      WCW-223: Today's Settings button, your circle, one group per screen, Costs off takes the Budget tab along
 *      e2e/glance.cjs   WCW-226: what today holds under the greeting, what's next per space, marks and the whole month in Calendar, times that aren't sure folded, settling up; 320 px in five languages
 *   8. e2e/fill.cjs     Fast availability entry: copy a day, repeat last week, import button, shift patterns, /shifts, /promise
 *      e2e/calendar-import.cjs  Calendar import v1: .ics/.csv preview, nothing saved before Keep, privacy, re-import, delete, errors, EN/CS phone+desktop
 *   9. e2e/whosin.cjs   Who's in on a plan: going/maybe/can't, cost split between the people going
 *      e2e/who-is-here.cjs  WCW-252: a typed name hasn't joined: Today waits with what needs two; days of somebody with an account are theirs, and votes and answers are always one's own (WCW-256) (320 px in five languages)
 *      e2e/own-answers.cjs  WCW-256, in scripts/e2e-cloud.mjs: with accounts on, nobody is answered for; the plan's card
 *      e2e/poll-suggest.cjs  WCW-145: anyone adds an answer to an open poll, or another time to a date poll, and it carries their vote
 *      e2e/poll-card.cjs  Decided polls: Share the result, card preview, Light/Dark, initials, share sheet
 *      e2e/receipt.cjs  WCW-228: a split bill as a small receipt: Share right after adding, the slip on the cost, a whole space evened out, 320 px in five languages
 *      e2e/split.cjs    WCW-244: a bill split while nobody else is in the space: a name typed with the cost, its receipt, one Undo; what a personal space says; 320 px in five languages
 *  10. e2e/notify.cjs   Notifications: never asked on load or signed out; Notifications page
 *  11. e2e/paint.cjs    Paint shifts: drag and finger-drag paint, tap off, eraser, Undo, own buttons
 *  12. e2e/today.cjs    Today cards: order by kind of space; Arrange Today (Pro, or NEXT_PUBLIC_PRO_PREVIEW=1)
 *      e2e/today-empty.cjs  Empty Today sections: one row to type into, Return adds, Undo
 *      e2e/kept.cjs     Did it happen? after a shared plan: kept count, no guilt + new time
 *      e2e/sunday.cjs   Sunday minute: opt-in on a Sunday, pick one plan, steps aside once there is one
 *      e2e/agreed.cjs   WCW-252: a time that is offered works for everybody, and an agreed one never changes quietly: busy hours before saving, the clash card, a moved plan's answers, a swapped shift, the saved rota
 *      e2e/loop.cjs     Roadmap Batch A: countdown to together, a plan a shift killed moves to the new best bet, a rota that keeps going
 *      e2e/rested.cjs   Roadmap B1: sleep after a night shift never offered (Today, Find time); Pro golden hour
 *      e2e/recap.cjs    Roadmap C1: last month together on Today in the first week, share picture, no names
 *      e2e/streak.cjs   WCW-199: forgiving weekly streak on Today, covered week + repair, milestone, one-tap thanks, EN/CS
 *      e2e/log-streak.cjs  WCW-223: days in a row you logged something, a new stamp, days off, off Today and back, 320 px in five languages
 *      e2e/empty-examples.cjs  Empty lists in a space: one example added in one tap
 *      e2e/phone-fit.cjs    A new person's Today fits 320/375/390 px phones in every language
 *  13. e2e/todos.cjs    Detailed to-dos: details on the list, New for you, Calendar, Find time busy, Pro hint
 *      e2e/reminders.cjs  WCW-224: long-term reminders: added from Add, quiet for months, up on Today, ticked to next year; menu, calendar file, 320 px in five languages
 *  15. e2e/replay.cjs   While you were away: others' list changes replay on open; own edits don't; tap skips; reduced motion
 *      e2e/moments.cjs  Small moments: each Add kind lands with its own drawn sign (plan keeps the burst); reduced motion draws none
 *      e2e/setup.cjs    Your setup, behind the Settings button: progress, a done moment per step since the last visit, the burst on the last, then gone
 *  14. e2e/sheets.cjs   Form sheets swipe away like iOS: flick, pull, change of mind; guarded once typed in
 *  15. e2e/quick.cjs    Smarter Add forms: plan and to-do typed as one line, chips read from it, day/time chips
 *      e2e/edit.cjs     Edit from a plan's, cost's or grocery item's menu: form comes back filled in, saves in place, Undo
 *  16. e2e/budget.cjs   WCW-223: the Budget page (Pro: month, lines, days, who paid; free: costs and total), its card on Today; order split, pay-back reminder
 *      e2e/costs.cjs    WCW-216: every Add kind reads back on Free; costs list, total, balance; solo; Kč in Czechia; EN/CS
 *  17. e2e/hold-menu.cjs Press and hold for an item's menu, three-dot button; tap, swipe and scroll unchanged
 *  18. e2e/swipe-rule.cjs One swipe rule on every list: right to left deletes, left to right Edit and More
 *  19. e2e/language.cjs  App languages: Settings → Language, no English flash on reload, Cyrillic font
 *  20. e2e/tab-bar.cjs   Tab bar: every tab shows its name, the highlight slides to the open one, fits at 320 px in every language
 *      e2e/install-demo.cjs Home Screen install, played: on the landing and in the app; steps, taps, reduced motion, 320 px
 *      e2e/install-aha.cjs  WCW-205: Home Screen only after an overlap/kept plan, each browser its own steps, Not now, offline Today (EN/CS)
 *  21. e2e/tips.cjs      Tips for hidden features: shown once beside the thing, tried counts, Tips page
 *      e2e/help.cjs      WCW-206: Help by topic, search EN/CS (accents ignored), support email, Download this space (390/320 dark/desktop)
 *      e2e/meals.cjs     WeCanEat beta (WCW-212) stays hidden in a normal build; the beta itself runs in scripts/e2e-meals.mjs
 *      e2e/drop.cjs      Drop it in (WCW-259) stays hidden in a normal build; the beta itself runs in scripts/e2e-meals.mjs
 *      e2e/booked.cjs    WCW-247: booked time isn't offered again, passed time can't be picked, marks survive a look at another range, + starts on the day in view; WCW-251: screens left open follow the clock, ticks and the next time together follow the calendar (5 languages at 320 px)
 *      e2e/recover.cjs   WCW-248: a copied link isn't called sent, no time together leads on to next week or your own times, a poll is closed knowingly and opened again; WCW-251: a link works until its last time, an unsent answer is one step back, two links of a day are two (5 languages at 320 px)
 *      e2e/small-phone.cjs  WCW-249: every shift in view on Paint your days, the name before the ideas and pinned column heads on /t, dates on the quick answers, a kept week that knows what it is for, the week over New Year (5 languages at 320 px)
 * GitHub runs them in parts side by side (WCW-232): E2E_PART="2/4" runs the second of four (scripts/lib/parts.mjs).
 * With --list it only names the suites it would run.
 * Set BASE_URL to run flow.cjs against an already running server instead.
 * Set SCREENSHOT_DIR to keep screenshots out of docs/ (CI does).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readPart, shareOut } from "./lib/parts.mjs";
import { startServer } from "./serve-static.mjs";

const listOnly = process.argv.includes("--list");
const { part, parts } = readPart(process.env.E2E_PART);
const partOf = shareOut(parts);
if (!listOnly && !existsSync("out/index.html")) {
  console.error("✗ out/ not found: run `npm run build:release` first");
  process.exit(1);
}
let server;
let base = process.env.BASE_URL;
if (!base && !listOnly) ({ server, url: base } = await startServer("out"));

let failed = 0, ran = 0;
// Async spawn: the server above runs in this process and must keep serving.
const run = (file, args = [], env = {}) => {
  if (partOf(file) !== part) return 0;
  ran++;
  if (listOnly) return console.log(file);
  const from = Date.now();
  return new Promise((ok) =>
    spawn(process.execPath, [file, ...args], { stdio: "inherit", env: { ...process.env, BASE_URL: base, ...env } }).on("exit", (code) => {
      console.log(`  ${file}: ${Math.round((Date.now() - from) / 1000)} s`);
      ok(code ?? 1);
    }),
  );
};
console.log(`\n▶ core flow against ${base}`);
failed += (await run("e2e/flow.cjs")) ? 1 : 0;
console.log("\n▶ motion and UX");
failed += (await run("e2e/motion.cjs")) ? 1 : 0;
failed += (await run("e2e/motion-detail.cjs")) ? 1 : 0;
failed += (await run("e2e/design-detail.cjs")) ? 1 : 0;
failed += (await run("e2e/feel.cjs")) ? 1 : 0;
failed += (await run("e2e/setup-payoff.cjs")) ? 1 : 0;
console.log("\n▶ PWA update and rollback");
failed += (await run("e2e/update-fresh.cjs", ["out"])) ? 1 : 0;
failed += (await run("e2e/update.cjs", ["out"])) ? 1 : 0;
failed += (await run("e2e/first-visit.cjs")) ? 1 : 0;
console.log("\n▶ text contrast, light and dark");
failed += (await run("e2e/contrast.cjs")) ? 1 : 0;
console.log("\n▶ Website languages and the short landing");
failed += (await run("e2e/site-languages.cjs")) ? 1 : 0;
failed += (await run("e2e/agent-pages.cjs")) ? 1 : 0;
failed += (await run("e2e/page-tools.cjs")) ? 1 : 0;
failed += (await run("e2e/ad-landing.cjs")) ? 1 : 0;
failed += (await run("e2e/site-look.cjs")) ? 1 : 0;
failed += (await run("e2e/landing-demo.cjs")) ? 1 : 0;
console.log("\n▶ Free Together link");
failed += (await run("e2e/together.cjs")) ? 1 : 0;
failed += (await run("e2e/send-loop.cjs")) ? 1 : 0;
failed += (await run("e2e/recipient.cjs")) ? 1 : 0;
failed += (await run("e2e/sample-templates.cjs")) ? 1 : 0;
failed += (await run("e2e/keep-overlap.cjs")) ? 1 : 0;
failed += (await run("e2e/share-lang.cjs")) ? 1 : 0;
failed += (await run("e2e/yours.cjs")) ? 1 : 0;
failed += (await run("e2e/group.cjs")) ? 1 : 0;
console.log("\n▶ Booked and passed time, nothing marked is lost, the day in view");
failed += (await run("e2e/booked.cjs")) ? 1 : 0;
failed += (await run("e2e/recover.cjs")) ? 1 : 0;
failed += (await run("e2e/small-phone.cjs")) ? 1 : 0;
console.log("\n▶ tour and What’s new");
failed += (await run("e2e/guide.cjs")) ? 1 : 0;
console.log("\n▶ Settings and personalisation");
failed += (await run("e2e/settings.cjs")) ? 1 : 0;
failed += (await run("e2e/you.cjs")) ? 1 : 0;
failed += (await run("e2e/glance.cjs")) ? 1 : 0;
console.log("\n▶ Fast availability entry");
failed += (await run("e2e/fill.cjs")) ? 1 : 0;
failed += (await run("e2e/calendar-import.cjs")) ? 1 : 0;
console.log("\n▶ Decided polls share as a card");
failed += (await run("e2e/poll-card.cjs")) ? 1 : 0;
failed += (await run("e2e/poll-suggest.cjs")) ? 1 : 0;
console.log("\n▶ A split bill as a receipt");
failed += (await run("e2e/receipt.cjs")) ? 1 : 0;
failed += (await run("e2e/split.cjs")) ? 1 : 0;
console.log("\n▶ Who’s in on plans");
failed += (await run("e2e/whosin.cjs")) ? 1 : 0;
failed += (await run("e2e/who-is-here.cjs")) ? 1 : 0;
console.log("\n▶ Notifications");
failed += (await run("e2e/notify.cjs")) ? 1 : 0;
console.log("\n▶ Paint shifts");
failed += (await run("e2e/paint.cjs")) ? 1 : 0;
console.log("\n▶ Today cards");
failed += (await run("e2e/today.cjs")) ? 1 : 0;
console.log("\n▶ Today empty states");
failed += (await run("e2e/today-empty.cjs")) ? 1 : 0;
failed += (await run("e2e/kept.cjs")) ? 1 : 0;
failed += (await run("e2e/sunday.cjs")) ? 1 : 0;
failed += (await run("e2e/agreed.cjs")) ? 1 : 0;
failed += (await run("e2e/loop.cjs")) ? 1 : 0;
failed += (await run("e2e/rested.cjs")) ? 1 : 0;
failed += (await run("e2e/recap.cjs")) ? 1 : 0;
failed += (await run("e2e/streak.cjs")) ? 1 : 0;
failed += (await run("e2e/log-streak.cjs")) ? 1 : 0;
failed += (await run("e2e/empty-examples.cjs")) ? 1 : 0;
failed += (await run("e2e/phone-fit.cjs")) ? 1 : 0;
console.log("\n▶ Detailed shared to-dos");
failed += (await run("e2e/todos.cjs")) ? 1 : 0;
console.log("\n▶ long-term reminders");
failed += (await run("e2e/reminders.cjs")) ? 1 : 0;
console.log("\n▶ Sheets swipe away like iOS");
failed += (await run("e2e/sheets.cjs")) ? 1 : 0;
console.log("\n▶ While you were away: list replay");
failed += (await run("e2e/replay.cjs")) ? 1 : 0;
failed += (await run("e2e/moments.cjs")) ? 1 : 0;
failed += (await run("e2e/setup.cjs")) ? 1 : 0;
console.log("\n▶ Smarter Add forms");
failed += (await run("e2e/quick.cjs")) ? 1 : 0;
console.log("\n▶ Change a saved plan, cost or grocery item");
failed += (await run("e2e/edit.cjs")) ? 1 : 0;
console.log("\n▶ Shared money: monthly budget, order split, reminder");
failed += (await run("e2e/budget.cjs")) ? 1 : 0;
failed += (await run("e2e/costs.cjs")) ? 1 : 0;
console.log("\n▶ Press and hold for an item's menu");
failed += (await run("e2e/hold-menu.cjs")) ? 1 : 0;
console.log("\n▶ One swipe rule on every list");
failed += (await run("e2e/swipe-rule.cjs")) ? 1 : 0;
console.log("\n▶ App languages");
failed += (await run("e2e/language.cjs")) ? 1 : 0;
console.log("\n▶ Tab bar with a name under every icon");
failed += (await run("e2e/tab-bar.cjs")) ? 1 : 0;
console.log("\n▶ Tips for hidden features");
failed += (await run("e2e/tips.cjs")) ? 1 : 0;
console.log("\n▶ Help and space download");
failed += (await run("e2e/help.cjs")) ? 1 : 0;
console.log("\n▶ Home Screen install, played");
failed += (await run("e2e/install-demo.cjs")) ? 1 : 0;
failed += (await run("e2e/install-aha.cjs")) ? 1 : 0;
console.log("\n▶ WeCanEat stays hidden in a normal build");
failed += (await run("e2e/meals.cjs", [], { MEALS_OFF: "1" })) ? 1 : 0;
console.log("\n▶ Drop it in stays hidden in a normal build");
failed += (await run("e2e/drop.cjs", [], { DROP_OFF: "1" })) ? 1 : 0;
console.log("\n▶ Low-battery day stays hidden in a normal build");
failed += (await run("e2e/low-battery.cjs", [], { LOW_OFF: "1" })) ? 1 : 0;
console.log("\n▶ Today together stays hidden in a normal build");
failed += (await run("e2e/day-together.cjs", [], { DAY_OFF: "1" })) ? 1 : 0;
console.log("\n▶ The picture of a week stays hidden in a normal build");
failed += (await run("e2e/week-picture.cjs", [], { WEEK_OFF: "1" })) ? 1 : 0;
server?.close();
console.log(failed ? `\n✗ ${failed} e2e suite(s) failed` : `\n✓ e2e suites passed (${ran}${parts > 1 ? `, part ${part} of ${parts}` : ""})`);
process.exit(failed ? 1 : 0);
