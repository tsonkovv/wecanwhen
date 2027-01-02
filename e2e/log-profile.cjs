// The stamps for days in a row, on your profile (WCW-223). Since Today together (WCW-261) that is where they live: Today
// has the weeks of all of you. What counts as a day, a new stamp and its moment, days off, 320 px in five languages.
// The row on Today, for a build without Today together, is in log-streak.cjs (`npm run e2e -- --off`).
//   BASE_URL=http://localhost:3000 [SCREENSHOT_DIR=…] node e2e/log-profile.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NEVER = /broke|broken|lost|missed your|fail/i;
const says = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();

/** The `n` days up to 24 December 2026, without the ones left out (days back from it). */
const daysTo = (n, out = []) => Array.from({ length: n }, (_, i) => i).filter((i) => !out.includes(i)).map((i) => new Date(Date.UTC(2026, 11, 24 - i)).toISOString().slice(0, 10)).sort();

/** Thursday 24 December 2026, 10:00 in Prague: these days are logged, and today you haven't touched anything. */
async function open(b, days, { lang = 'en', seen = [], ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = [];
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
  const row = p.getByTestId('profile-streak'), sheet = p.getByTestId('log-sheet');
  const today = async () => { await p.goto(B + '/app'); await p.waitForSelector('main .today-widget'); };
  const profile = async () => { await p.goto(B + '/app/you'); await row.waitFor(); return says(row); };
  const logged = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-log-v1'))[''].days.includes('2026-12-24'));
  const close = async () => { ok(!errors.length, `no page errors ${errors.join(' | ')}`); await ctx.close(); };
  return { p, row, sheet, today, profile, logged, close };
}

async function aNewStamp(b, opts, tag) {
  const { p, row, sheet, today, profile, logged, close } = await open(b, daysTo(3, [0]), opts);
  const calm = opts.reducedMotion === 'reduce';
  await today();
  ok(await p.getByTestId('log-streak').count() === 0, `${tag}: Today has no second row that counts days`);
  ok(/2 days in a row/.test(await profile()) && !/New stamp/.test(await says(row)), `${tag}: two days so far`);
  await today();
  await p.getByRole('checkbox', { name: /Clean kitchen/ }).first().click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-log-v1'))[''].days.includes('2026-12-24'));
  const now = await profile();
  ok(/3 days in a row/.test(now) && /New stamp/.test(now), `${tag}: a to-do ticked off on Today logs the day, and the third brings a stamp (${now})`);
  await p.evaluate(() => { window.__bursts = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains('burst')) window.__bursts++; }))).observe(document.documentElement, { childList: true, subtree: true }); });
  await row.tap();
  await sheet.waitFor();
  await p.waitForTimeout(1200);
  const first = await says(sheet.locator('.ls-stamps li').first());
  ok(/Sprout/.test(first) && /24 Dec/.test(first), `${tag}: the stamp has the day you earned it (${first})`);
  ok(await p.evaluate(() => window.__bursts) === (calm ? 0 : 1), `${tag}: ${calm ? 'nothing flies with less motion' : 'celebrated once, where it lands'}`);
  ok(/1 of 6/.test(await says(sheet)) && /You have 1 left/.test(await says(sheet)), `${tag}: the card counts stamps and days off`);
  ok(await sheet.getByRole('img', { name: '3 days logged in the last four weeks' }).count() === 1, `${tag}: four weeks at a glance, with their number for a screen reader`);
  ok(await sheet.getByRole('switch').count() === 0, `${tag}: and no switch for a row that Today doesn't have`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/log-profile-${tag}.png` });
  await p.getByRole('button', { name: 'Close' }).tap();
  await sheet.waitFor({ state: 'hidden' });
  ok(/1 of 6 stamps/.test(await says(row)), `${tag}: looked at, it is one of your stamps`);
  ok(/1 of 6 stamps/.test(await profile()) && await logged(), `${tag}: and isn’t new again after a reload`);
  await close();
}

async function whatCounts(b) {
  const { p, today, profile, logged, close } = await open(b, daysTo(6, [0]));
  await today();
  await p.getByRole('button', { name: /More for Clean kitchen/ }).first().click();
  await p.getByRole('menuitem', { name: /Delete/ }).click();
  await p.waitForTimeout(400);
  ok(!(await logged()) && /5 days in a row/.test(await profile()), 'deleting something is not a logged day');
  await today();
  await p.locator('main').getByRole('button', { name: 'Free tonight', exact: true }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-log-v1'))[''].days.includes('2026-12-24'));
  ok(/6 days in a row/.test(await profile()), 'marking a free evening is');
  await close();
}

async function daysOff(b) {
  const one = await open(b, daysTo(6, [0, 1]));
  ok(/4 days in a row/.test(await one.profile()), 'one quiet day is covered, the streak goes on');
  await one.row.tap();
  await one.sheet.waitFor();
  ok(/You have 0 left/.test(await says(one.sheet)), 'and the card says no day off is left');
  await one.close();
  const two = await open(b, daysTo(12, [0, 1, 2]), { seen: [3, 7] });
  ok(/9 days in a row/.test(await two.profile()), 'seven logged days earn another day off: two quiet days are covered too');
  await two.close();
  const three = await open(b, daysTo(13, [0, 1, 2, 3]), { seen: [3, 7] });
  const head = await three.profile();
  ok(/Start a new streak/.test(head) && !NEVER.test(head), `after three it starts again, without a word about it (${head})`);
  await three.row.tap();
  await three.sheet.waitFor();
  const words = await says(three.sheet);
  ok(/2 of 6/.test(words) && /Your longest: 9 days/.test(words) && !NEVER.test(words), 'your stamps and your longest streak stay yours');
  await three.close();
}

async function fits(b, lang) {
  const { p, row, sheet, profile, close } = await open(b, daysTo(12), { lang, seen: [3, 7], viewport: { width: 320, height: 640 } });
  const cut = (l) => l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [
      ...[...el.querySelectorAll('.astryx-text, .ls-count')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent),
      ...[...el.querySelectorAll('*')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && (x.right > r.right + 1.5 || x.left < r.left - 1.5) && !e.closest('svg, .stamp'); }).map((e) => `outside: ${e.className}`),
    ].join(' | ');
  });
  const head = await profile();
  ok(!(await cut(row)) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} 320 px: the row holds all its words (${head}) ${await cut(row)}`);
  await row.tap();
  await sheet.waitFor();
  await p.waitForTimeout(500);
  ok(!(await cut(sheet)), `${lang} 320 px: so does the card ${await cut(sheet)}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/log-profile-320-${lang}.png` });
  await close();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  await aNewStamp(b, {}, 'phone');
  await aNewStamp(b, { reducedMotion: 'reduce', colorScheme: 'dark' }, 'phone-dark-calm');
  await whatCounts(b);
  await daysOff(b);
  await Promise.all(['en', 'cs', 'pl', 'uk', 'bg'].map((lang) => fits(b, lang)));
  await b.close();
  console.log('\n✓ the stamps on your profile');
})().catch((e) => { console.error(e); process.exit(1); });
