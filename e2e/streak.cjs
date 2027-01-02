// WCW-199 (Muse queue item 9): forgiving weekly streak on Today, freeze + repair, milestone,
// one-tap thanks, never "broken" in words. EN + CS, phone + desktop, Europe/Prague.
//   BASE_URL=http://localhost:3000 [SCREENSHOT_DIR=…] node e2e/streak.cjs
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const CS = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/lib/i18n/messages/cs.json'), 'utf8'));
const NEVER = /broke|broken|lost your|přeruš|ztrati/i;

async function open(b, opts, locale, keptDays) {
  const ctx = await quiet(b, { ...opts, locale, timezoneId: 'Europe/Prague', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // Tuesday 22 Dec 2026: last week (14 Dec) is the newest complete week.
  await p.clock.setFixedTime(new Date('2026-12-22T10:00:00+01:00'));
  await p.goto(B + '/app');
  const t = (k) => (locale.startsWith('cs') ? (typeof CS[k] === 'string' ? CS[k] : k) : k);
  await p.getByRole('button', { name: t('Just exploring? Try it with demo data') }).click();
  await p.waitForSelector('main .today-widget');
  await p.evaluate((days) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    s.events = [];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    localStorage.setItem('wcw-kept', JSON.stringify(Object.fromEntries(days.map((d, i) => ['k' + i, { a: 'kept', day: d }]))));
  }, keptDays);
  await p.reload();
  await p.waitForSelector('main .today-widget');
  return { ctx, p, errors, t };
}

// A shared plan that ended last night, not answered yet.
const planLastNight = (p) => p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const sp = s.spaces.find((x) => x.kind !== 'personal' && x.members.length > 1);
  const at = (h) => new Date(2026, 11, 21, h).getTime();
  s.events.push({ id: 'last', spaceId: sp.id, title: 'Dinner out', start: at(19), end: at(21), allDay: false });
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
});

const shot = async (p, el, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(900);
  await el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};

async function streakAndMilestone(b, opts, locale, tag) {
  const { ctx, p, errors } = await open(b, opts, locale, ['2026-12-02', '2026-12-09', '2026-12-16']);
  const row = p.getByTestId('streak');
  await row.waitFor();
  const text = await row.innerText();
  ok(/3/.test(text) && (await row.locator('.streak-week').count()) === 8, `${tag}: 3 weeks in a row on Today, eight-week row (${text.replace(/\n/g, ' ')})`);
  ok(!NEVER.test(text), `${tag}: no guilt words`);
  await shot(p, row, `streak-${tag}`);
  await planLastNight(p);
  await p.reload();
  const card = p.getByTestId('kept-prompt');
  await card.waitFor();
  ok(!(await row.count()), `${tag}: while "Did it happen?" waits, the row steps aside`);
  await card.getByRole('button').first().click();
  await p.waitForTimeout(400);
  const after = await card.innerText();
  ok(/4/.test(after), `${tag}: milestone 4 weeks (${after.replace(/\n/g, ' ')})`);
  await shot(p, card, `streak-milestone-${tag}`);
  ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

async function frozenAndRepair(b, opts, locale, tag) {
  const { ctx, p, errors, t } = await open(b, opts, locale, ['2026-12-02', '2026-12-09']);
  const row = p.getByTestId('streak');
  await row.waitFor();
  ok(await row.getAttribute('data-frozen') === 'true', `${tag}: last week quiet → covered, not broken`);
  ok(await row.getByText(t('Last week was quiet, so your streak waited. Keep one plan this week and it carries on.')).isVisible(), `${tag}: says the streak waited`);
  ok((await row.locator('.streak-week[data-mark="covered"]').count()) === 1, `${tag}: the covered week is marked`);
  await shot(p, row, `streak-frozen-${tag}`);
  await planLastNight(p);
  await p.reload();
  const card = p.getByTestId('kept-prompt');
  await card.waitFor();
  await card.getByRole('button').first().click();
  await p.waitForTimeout(400);
  const after = await card.innerText();
  ok(/3/.test(after) && !NEVER.test(after), `${tag}: repaired, 3 weeks (${after.replace(/\n/g, ' ')})`);
  const thanks = card.getByRole('button', { name: new RegExp(locale.startsWith('cs') ? 'Poděkovat' : 'Say thanks') });
  ok(await thanks.isVisible(), `${tag}: one-tap thanks offered`);
  await shot(p, card, `streak-repaired-${tag}`);
  await p.evaluate(() => { try { delete Navigator.prototype.share; } catch {} });
  await thanks.click();
  await p.waitForTimeout(300);
  const copied = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  ok(/3/.test(copied) && !/Dinner/.test(copied), `${tag}: thanks text has the streak, no plan title (${copied})`);
  ok(!(await thanks.count()), `${tag}: thanks sent once`);
  ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

async function gone(b) {
  const { ctx, p } = await open(b, devices['iPhone 13'], 'en-GB', ['2026-12-02']);
  ok(!(await p.getByTestId('streak').count()), 'two quiet weeks: no row, nothing negative');
  await ctx.close();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const phone = devices['iPhone 13'];
  const desk = { viewport: { width: 1280, height: 860 } };
  await streakAndMilestone(b, phone, 'en-GB', 'en-phone');
  await streakAndMilestone(b, phone, 'cs-CZ', 'cs-phone');
  await streakAndMilestone(b, { ...desk, colorScheme: 'dark' }, 'en-GB', 'en-desktop-dark');
  await frozenAndRepair(b, phone, 'en-GB', 'en-phone');
  await frozenAndRepair(b, phone, 'cs-CZ', 'cs-phone');
  await frozenAndRepair(b, desk, 'cs-CZ', 'cs-desktop');
  await frozenAndRepair(b, { ...devices['iPhone SE'], colorScheme: 'dark' }, 'en-GB', 'en-320-dark');
  await gone(b);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
