// Tips for hidden features (WCW-106): the hold tip shows once beside an item, never
// over it; holding the item counts and the tip says so once the menu closes; it
// doesn't come back; the next tip waits its turn. Something tried before its tip
// never gets one. /app/tips lists them, the practice row really holds, and the
// switch turns tips off. No tip comes over a screen nobody has touched yet, right after setup, and none on
// Paint before something is painted (WCW-252).
//   BASE_URL=http://localhost:3000 node e2e/tips.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('wcw-guide')) localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '9999.0.0' })); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  let t0 = 0, n = 0;
  const touch = (type, x, y) => {
    if (type === 'touchStart') { t0 = Date.now() / 1000; n = 0; }
    return cdp.send('Input.dispatchTouchEvent', { type, timestamp: t0 + n++ * 0.012, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  };
  const holdAt = async (x, y) => { await touch('touchStart', x, y); await p.waitForTimeout(750); await touch('touchEnd'); await p.waitForTimeout(400); };
  const tips = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-tips') || 'null'));
  const card = p.locator('.tip-card');

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const home = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  // The People tab is where somebody invites: a tip there lay over "Sign in with email" (WCW-243). It waits for the next tab.
  await p.goto(`${B}/app/space?id=${home}&tab=people`);
  await p.locator('[data-hold-key]').first().waitFor();
  await p.waitForTimeout(3500);
  ok(await card.count() === 0 && !(await tips())?.seen.includes('hold'), 'no tip where somebody is inviting, and it does not count as shown');
  await p.locator('.space-tabs .astryx-tab', { hasText: 'Tasks' }).click();
  await card.waitFor({ timeout: 10000 });
  ok(await card.getByText('Press and hold an item').isVisible(), 'hold tip shows on a list of items');
  const ring = await p.locator('.tip-ring').boundingBox();
  const box = await card.boundingBox();
  ok(box.y + box.height <= ring.y + 1 || box.y >= ring.y + ring.height - 1, 'tip sits beside the item, not over it');
  ok((await tips()).seen.includes('hold'), 'shown once is remembered');

  await holdAt(ring.x + ring.width / 2, ring.y + ring.height / 2);
  ok(await p.getByRole('menu').isVisible(), 'holding the item opens its real menu');
  ok((await tips()).tried.includes('hold'), 'holding counts as tried');
  await p.keyboard.press('Escape');
  await card.getByText('That’s it. Every item has this menu.').waitFor({ timeout: 3000 });
  ok(true, 'tip says so once the menu closes');
  await card.waitFor({ state: 'detached', timeout: 4000 });
  ok(true, 'and leaves by itself');

  await p.reload();
  await p.waitForTimeout(3500);
  ok(await card.count() === 0, 'no second tip within 90 seconds, hold tip never again');

  // Swipe was never tried, but tried-before-shown must skip: mark paint tried, open Paint.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-tips')); s.lastAt = 0; s.tried.push('paint-drag'); localStorage.setItem('wcw-tips', JSON.stringify(s)); });
  await p.goto(B + '/app/paint');
  await p.waitForTimeout(3500);
  ok(await card.count() === 0, 'a feature already used never gets its tip');

  await p.goto(B + '/app/settings');
  await p.getByRole('link', { name: /Tips/ }).click();
  await p.getByRole('heading', { name: 'Tips', level: 1 }).waitFor();
  await p.waitForTimeout(900);
  ok(await p.getByText('2 of 8 tried').isVisible(), 'Tips counts what was tried');
  const row = p.locator('[data-hold-key="practice-hold"]');
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const r = await row.boundingBox();
  await holdAt(r.x + r.width / 2, r.y + r.height / 2);
  ok(await p.getByRole('menu').isVisible(), 'the practice row really holds');
  await p.keyboard.press('Escape');

  await p.getByRole('switch', { name: 'Show tips as I go' }).click();
  ok((await tips()).off === true, 'switch turns tips off');
  await p.getByRole('button', { name: 'Show tips again' }).click();
  const after = await tips();
  ok(after.off === false && after.seen.length === 0 && after.tried.includes('hold'), 'show again: tips back on, tried kept');

  // Today's first tip (WCW-069 step 11): tap a day. Tapping one opens its bubble and counts.
  const ctx2 = await b.newContext({ ...devices['iPhone 13'] });
  await ctx2.addInitScript(() => { try { if (!localStorage.getItem('wcw-guide')) localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '9999.0.0' })); } catch {} });
  const q = await ctx2.newPage();
  q.on('pageerror', (e) => errors.push(e.message));
  await q.goto(B + '/app');
  await q.click('text=Try it with demo data');
  await q.goto(B + '/app');
  await q.locator('.week-strip').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const card2 = q.locator('.tip-card');
  await q.waitForTimeout(4000);
  ok(await card2.count() === 0, 'a Today nobody has touched yet keeps its tip back');
  await q.touchscreen.tap(6, 320); // beside the cards: any touch of their own will do
  await card2.getByText('Tap a day').waitFor({ timeout: 10000 });
  ok(true, 'Today shows the tap-a-day tip');
  await q.locator('.week-day-btn').nth(1).click();
  await q.getByRole('dialog').filter({ has: q.locator('.day-bubble-grid') }).waitFor();
  ok(await q.evaluate(() => JSON.parse(localStorage.getItem('wcw-tips')).tried.includes('day-tap')), 'tapping a day counts as tried');
  // Paint: the "hold" tip would cover the days you came to paint.
  await q.evaluate(() => localStorage.setItem('wcw-tips', JSON.stringify({ seen: ['day-tap', 'paint-drag'], tried: [], lastAt: 0, off: false })));
  await q.goto(B + '/app/paint');
  await q.locator('.paint-grid').waitFor();
  await q.touchscreen.tap(6, 320);
  await q.waitForTimeout(4000);
  ok(await card2.count() === 0, 'Paint: no tip before something is painted');
  await q.locator('.paint-grid button:not([disabled])').last().tap();
  await card2.getByText('Press and hold an item').waitFor({ timeout: 10000 });
  ok(true, 'and it comes once something is');
  await ctx2.close();

  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
