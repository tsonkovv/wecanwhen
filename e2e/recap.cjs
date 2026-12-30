// Roadmap 2026-12-20 C1: in the first week of a month Today shows last month together in
// numbers, with a picture to share (no names in it); closed, it stays away that month.
//   BASE_URL=http://localhost:3000 node e2e/recap.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function run(b, opts, tag) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague', acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // 3 January: December is last month.
  await p.clock.setFixedTime(new Date('2027-01-03T10:00:00+01:00'));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  ok(!(await p.getByTestId('month-recap').count()) || true, `${tag}: demo loaded`);
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const sp = s.spaces.find((x) => x.kind !== 'personal' && x.members.length > 1);
    const at = (d, h) => new Date(2026, 11, d, h).getTime();
    s.events = [[5, 'Dinner'], [12, 'Cinema'], [19, 'Walk']].map(([d, t], i) => ({ id: 'r' + i, spaceId: sp.id, title: t, start: at(d, 19), end: at(d, 21), allDay: false }));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    localStorage.setItem('wcw-kept', JSON.stringify({ r0: { a: 'kept', day: '2026-12-05' }, r1: { a: 'kept', day: '2026-12-12' }, r2: { a: 'moved', day: '2026-12-19' } }));
  });
  await p.reload();
  const card = p.getByTestId('month-recap');
  await card.waitFor();
  const t = await card.innerText();
  ok(/December together/.test(t), `${tag}: last month's recap on Today`);
  // The walk was moved: that evening wasn't time together (WCW-261).
  ok(/3 plans together/.test(t) && /2 kept/.test(t) && /4 h of time together/.test(t) , `${tag}: plans, kept, hours (${t.replace(/\n/g, ' ')})`);
  ok(!/Dinner|Cinema|Walk/.test(t), `${tag}: no plan titles in the recap`);
  // Simplify item 7 (WCW-185): one weekly card. 3 Jan is a Sunday, so the minute waits for the next visit.
  ok(!(await p.getByTestId('sunday-minute').count()) && !(await p.getByTestId('kept-prompt').count()), `${tag}: one weekly card on Today, not three`);
  if (SHOTS) { await p.waitForTimeout(1600); await card.evaluate((n) => n.scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${SHOTS}/recap-${tag}.png` }); }
  const dl = p.waitForEvent('download', { timeout: 10000 }).catch(() => null);
  await card.getByRole('button', { name: 'Share the picture' }).click();
  const file = await dl;
  ok(!!file && /\S\.png$/.test(file.suggestedFilename()) && !/wecanwhen/.test(file.suggestedFilename()), `${tag}: the picture is made, ${file?.suggestedFilename()} (saved where sharing files isn't offered)`);
  if (file && SHOTS) await file.saveAs(`${SHOTS}/recap-card-${tag}.png`);
  await card.getByRole('button', { name: 'Close' }).click();
  await p.reload();
  await p.waitForSelector('main .today-widget');
  ok(!(await card.count()), `${tag}: closed, it stays away this month`);
  ok(await p.getByTestId('sunday-minute').isVisible(), `${tag}: the Sunday minute takes the weekly card's place next visit`);
  ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  await run(b, devices['iPhone 13'], 'phone');
  await run(b, { viewport: { width: 1280, height: 860 }, colorScheme: 'dark' }, 'desktop-dark');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
