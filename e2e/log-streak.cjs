// Logging streak (WCW-223): a day counts when you add, change or tick something off; stamps come at
// 3, 7, 14, 30, 60 and 100 days; a missed day is covered by a day off, two quiet ones start it again
// without a word. A switch takes it off Today. Kept on the device.
// Visitors have Today together (WCW-261), so for them it is on the profile: log-profile.cjs. This one needs a build
// without it: `node scripts/shipped.mjs --off npm run build:release && npm run e2e -- --off`.
//   BASE_URL=http://localhost:3000 [SCREENSHOT_DIR=…] node e2e/log-streak.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NEVER = /broke|broken|lost|missed your|fail/i;

/** The `n` days up to 24 December 2026, without the ones left out (days back from it). */
const daysTo = (n, out = []) => Array.from({ length: n }, (_, i) => i).filter((i) => !out.includes(i)).map((i) => new Date(Date.UTC(2026, 11, 24 - i)).toISOString().slice(0, 10)).sort();

/** The sample planner on Thursday 24 December 2026, 10:00 in Prague, with these days logged and nothing by you today. */
async function open(b, days, { lang = 'en', seen = [], ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-24T10:00:00+01:00'));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  await p.evaluate(([days, seen, lang]) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    s.activity = [];
    s.shopping.forEach((x) => { delete x.addedBy; });
    s.tasks.forEach((x) => { delete x.by; });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    localStorage.setItem('wcw-log-v1', JSON.stringify({ '': { days, seen } }));
    if (lang !== 'en') localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: lang }));
  }, [days, seen, lang]);
  await p.reload();
  await p.waitForSelector('main .today-widget');
  return { ctx, p, errors, ticket: p.getByTestId('log-streak') };
}
const says = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
const kept = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-log-v1'))[''].days);
/** A tap anywhere on the ticket, as on a phone. */
const tapTicket = (ticket) => ticket.tap({ position: { x: 60, y: 24 } });

async function aNewStamp(b, opts, tag) {
  const { ctx, p, errors, ticket } = await open(b, daysTo(3, [0]), opts);
  const calm = opts.reducedMotion === 'reduce';
  await p.evaluate(() => { window.__bursts = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains('burst')) window.__bursts++; }))).observe(document.documentElement, { childList: true, subtree: true }); });
  ok(/2 days in a row/.test(await says(ticket)) && await ticket.locator('[data-now]').getAttribute('data-mark') === 'open', `${tag}: two days so far, today still open`);
  const link = ticket.getByRole('button');
  ok(/Nothing logged today yet\. Next stamp: Sprout, Today/.test(await link.getAttribute('aria-label')), `${tag}: a screen reader hears where it stands and what is next`);
  await p.getByRole('checkbox', { name: /Clean kitchen/ }).first().click();
  await p.waitForFunction(() => document.querySelector('[data-testid="log-streak"]')?.dataset.days === '3');
  ok(await ticket.locator('[data-now]').getAttribute('data-mark') === 'logged' && /3 days in a row/.test(await says(ticket)), `${tag}: ticking a to-do off logs the day`);
  ok(/New stamp/.test(await says(ticket)), `${tag}: the third day brings a stamp, said on the ticket`);
  await p.waitForTimeout(300);
  // The ticket stands under your days (WCW-250): the stamp waits until you see it.
  ok(await p.evaluate(() => window.__bursts) === 0, `${tag}: nothing is celebrated out of view`);
  await ticket.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__bursts) === (calm ? 0 : 1), `${tag}: ${calm ? 'nothing flies with less motion' : 'celebrated once'}`);
  ok((await kept(p)).includes('2026-12-24'), `${tag}: the day is kept on the device`);
  if (SHOTS) { await p.waitForTimeout(1500); await p.screenshot({ path: `${SHOTS}/log-streak-${tag}.png` }); }

  await tapTicket(ticket);
  const sheet = p.getByTestId('log-sheet');
  await sheet.waitFor();
  await p.waitForTimeout(1200);
  const first = sheet.locator('.ls-stamps li').first();
  ok(/Sprout/.test(await says(first)) && /24 Dec/.test(await says(first)), `${tag}: the stamp has the day you earned it (${await says(first)})`);
  ok(/1 of 6/.test(await says(sheet)) && /You have 1 left/.test(await says(sheet)), `${tag}: the card counts stamps and days off`);
  ok(await sheet.getByRole('img', { name: '3 days logged in the last four weeks' }).count() === 1, `${tag}: four weeks at a glance, with their number for a screen reader`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/log-streak-sheet-${tag}.png` });
  await p.getByRole('button', { name: 'Close' }).tap();
  await sheet.waitFor({ state: 'hidden' });
  ok(/In 4 days/.test(await says(ticket)) && !/New stamp/.test(await says(ticket)), `${tag}: looked at, the ticket turns to the next stamp`);
  await p.reload();
  await ticket.waitFor();
  await p.waitForTimeout(600);
  ok(await p.locator('.burst').count() === 0 && !/New stamp/.test(await says(ticket)), `${tag}: it isn’t new again after a reload`);
  ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

async function whatCounts(b) {
  const { ctx, p, ticket } = await open(b, daysTo(6, [0]));
  // Taking something away isn't logging; putting it back changes nothing either.
  await p.getByRole('button', { name: /More for Clean kitchen/ }).first().click();
  await p.getByRole('menuitem', { name: /Delete/ }).click();
  await p.waitForTimeout(400);
  ok(await ticket.getAttribute('data-days') === '5' && !(await kept(p)).includes('2026-12-24'), 'deleting something is not a logged day');
  // Adding is: free time, from the buttons under the week.
  await p.locator('main').getByRole('button', { name: 'Free tonight', exact: true }).click();
  await p.waitForFunction(() => document.querySelector('[data-testid="log-streak"]')?.dataset.days === '6');
  ok(true, 'marking a free evening is');
  await ctx.close();
}

async function daysOff(b) {
  // Yesterday was quiet: covered.
  const a = await open(b, daysTo(6, [0, 1]));
  ok(await a.ticket.getAttribute('data-days') === '4' && await a.ticket.locator('[data-mark="off"]').count() === 1, 'one quiet day is covered, the streak goes on');
  await tapTicket(a.ticket);
  const sheet = a.p.getByTestId('log-sheet');
  await sheet.waitFor();
  ok(/You have 0 left/.test(await says(sheet)), 'and the card says no day off is left');
  await a.ctx.close();
  // Nine days earned a second day off, so two quiet days are covered as well.
  const y = await open(b, daysTo(12, [0, 1, 2]), { seen: [3, 7] });
  ok(await y.ticket.getAttribute('data-days') === '9' && await y.ticket.locator('[data-mark="off"]').count() === 2, 'seven logged days earn another day off: two quiet days are covered too');
  await y.ctx.close();
  // A third one isn't: it starts again, the stamps stay.
  const z = await open(b, daysTo(13, [0, 1, 2, 3]), { seen: [3, 7] });
  ok(/Start a new streak/.test(await says(z.ticket)) && !NEVER.test(await says(z.ticket)), `after three it starts again, without a word about it ("${await says(z.ticket)}")`);
  await tapTicket(z.ticket);
  const zs = z.p.getByTestId('log-sheet');
  await zs.waitFor();
  const words = await says(zs);
  ok(/2 of 6/.test(words) && /Your longest: 9 days/.test(words) && !NEVER.test(words), 'your stamps and your longest streak stay yours');

  // ---------- off Today, and back ----------
  await zs.getByRole('switch', { name: /Show on Today/ }).click();
  await z.p.getByRole('button', { name: 'Close' }).tap();
  await z.ticket.waitFor({ state: 'detached' });
  await z.p.reload();
  await z.p.waitForSelector('main .today-widget');
  await z.p.waitForTimeout(500);
  ok(await z.ticket.count() === 0, 'switched off, it stays off Today');
  await z.p.goto(B + '/app/settings?show=home');
  await z.p.getByRole('switch', { name: /Logging streak/ }).click();
  await z.p.goto(B + '/app');
  await z.ticket.waitFor();
  ok(true, 'and Settings brings it back');
  await z.ctx.close();
}

async function firstDay(b) {
  const p = await (await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' })).newPage();
  p.setDefaultTimeout(10000);
  await p.goto(B + '/app');
  await p.getByLabel('What should we call you?').fill('Sam');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('button', { name: /^Skip, I/ }).click();
  await p.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await p.getByRole('button', { name: 'Start planning' }).click();
  await p.waitForSelector('.nav');
  await p.waitForTimeout(900);
  ok(await p.getByTestId('log-streak').count() === 0, 'an empty planner has no streak to talk about');
  await p.locator('.nav .add').tap();
  await p.waitForTimeout(600); // the sheet is up
  const card = await p.getByRole('button', { name: /^Task:/ }).boundingBox();
  await p.touchscreen.tap(card.x + card.width / 2, card.y + card.height / 2);
  await p.getByRole('dialog').getByRole('textbox').first().fill('Book dentist');
  await p.getByRole('dialog').getByRole('button', { name: /^Add task/ }).tap();
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(700);
  const days = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-log-v1'))['']?.days ?? []);
  ok(days.length === 1 && await p.getByTestId('log-streak').count() === 0, 'the first thing you add starts it, and one day is no row yet (WCW-252)');
  await p.evaluate(() => {
    const log = JSON.parse(localStorage.getItem('wcw-log-v1'));
    const [y, m, d] = log[''].days[0].split('-').map(Number);
    log[''].days.unshift(new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10));
    localStorage.setItem('wcw-log-v1', JSON.stringify(log));
  });
  await p.reload();
  await p.getByTestId('log-streak').waitFor();
  ok(/2 days in a row/.test(await says(p.getByTestId('log-streak'))), 'the second day in a row shows it');
  await p.context().close();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  await aNewStamp(b, {}, 'phone');
  await aNewStamp(b, { reducedMotion: 'reduce', colorScheme: 'dark' }, 'phone-dark-calm');
  await whatCounts(b);
  await daysOff(b);
  await firstDay(b);

  // ---------- 320 px, every language ----------
  await Promise.all(['en', 'cs', 'pl', 'uk', 'bg'].map(async (lang) => {
    const { ctx, p, errors, ticket } = await open(b, daysTo(12), { lang, seen: [3, 7], viewport: { width: 320, height: 640 } });
    const fits = (sel) => p.locator(sel).evaluate((el) => {
      const cut = [...el.querySelectorAll('.astryx-text, .ls-when, .ls-count')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent);
      const r = el.getBoundingClientRect();
      const out = [...el.querySelectorAll('*')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && (x.right > r.right + 1.5 || x.left < r.left - 1.5) && !e.closest('svg, .stamp'); }).length;
      return { cut, out, wide: document.documentElement.scrollWidth - innerWidth };
    });
    const t = await fits('[data-testid="log-streak"]');
    ok(!t.cut.length && !t.out && t.wide <= 0, `${lang} 320 px: the ticket holds all its words ("${await says(ticket)}")`);
    await tapTicket(ticket);
    await p.getByTestId('log-sheet').waitFor();
    await p.waitForTimeout(500);
    const s = await fits('[data-testid="log-sheet"]');
    ok(!s.cut.length && !s.out, `${lang} 320 px: so does the card (${s.cut.join(' | ')})`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/log-streak-320-${lang}.png` });
    ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
