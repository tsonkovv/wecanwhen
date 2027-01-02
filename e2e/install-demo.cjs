// Home Screen install, played (WCW-131, moved by WCW-156, WCW-205, WCW-252): on a Free Together result
// with an overlap that was kept on this phone, a closed "Put it on your phone" row; on an iPhone it plays Share → Add to Home
// Screen → Add, ticks each step, lands on the Home Screen; taps jump or step on; Android
// gets only its own steps; reduced motion shows still pictures; nothing overflows at 320 px.
//   BASE_URL=http://localhost:3000 node e2e/install-demo.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const SHOTS = process.env.SCREENSHOT_DIR;

(async () => {
  const b = await chromium.launch();
  const errors = [];

  // WCW-205 (Muse item 14): install comes only once there is an overlap on screen. A sender makes a
  // link on another phone (no install row there: nobody has answered), the tested phone answers it.
  const EVENINGS = [1 * 4 + 2, 3 * 4 + 2, 6 * 4 + 2];
  const makeLink = async (pg) => {
    const sender = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
    await sender.goto(B + '/t', { waitUntil: 'networkidle' });
    for (const i of EVENINGS) await sender.locator('button.ft-cell').nth(i).click();
    await sender.getByLabel('Your name').fill('Alex');
    await sender.getByRole('button', { name: /get my link/i }).click();
    await sender.getByRole('heading', { name: /now send it to your person/i }).waitFor();
    if (await sender.locator('details.ft-install').count()) throw new Error('FAIL: install row shown before anyone answered');
    const link = await sender.getByRole('textbox', { name: 'Link', exact: true }).inputValue();
    await sender.context().close();
    await pg.goto(link);
    await pg.getByRole('button', { name: 'Pick exact days instead' }).click();
    await pg.getByLabel('Your name').fill('Sam');
    for (const i of EVENINGS) await pg.locator('button.ft-cell').nth(i).click();
    await pg.getByRole('button', { name: 'Show our overlap' }).click();
    await pg.getByTestId('best-bet').waitFor();
    // WCW-252: an icon that opens an empty app is no offer. The row comes once the week is kept here.
    if (await pg.locator('details.ft-install').count()) throw new Error('FAIL: install row shown before anything is on this phone');
    const result = pg.url();
    await pg.getByRole('button', { name: /^Keep it in/ }).click();
    await pg.waitForURL(/\/app\/find-time/);
    await pg.goto(result);
    await pg.getByTestId('best-bet').waitFor();
  };

  const land = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  land.on('pageerror', (e) => errors.push(e.message));
  await land.goto(B + '/', { waitUntil: 'networkidle' });
  ok(await land.locator('#install, .lp-get').count() === 0, 'the landing has no install section or hero install nudge');
  await land.close();

  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await makeLink(p);
  const box = p.locator('details.ft-install');
  ok(await box.count() === 1 && !(await box.evaluate((d) => d.open)), 'with a kept overlap on screen: one closed "Put it on your phone" row');
  await box.locator('summary').click();
  const demo = box.locator('.idm');
  await demo.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => document.querySelector('.ft-install .idm')?.getAttribute('data-frame') === '3', null, { timeout: 12000 });
  ok(await demo.locator('.idm-step[data-done]').count() === 3, 'iPhone Safari: opened, it plays the three taps');
  ok(await demo.locator('.idm-home').isVisible(), 'and lands on the Home Screen');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/install-demo-landed.png` });
  await demo.getByRole('button', { name: 'Step 3' }).click();
  ok(await demo.getAttribute('data-frame') === '2' && await (await demo.locator('.idm-caption').textContent()) === 'Keep Open as Web App on and tap Add.', 'a step number jumps to that step');
  await demo.getByRole('button', { name: 'Show the next step' }).click();
  ok(await demo.getAttribute('data-frame') === '3', 'a tap on the phone shows the next step');
  await demo.getByRole('button', { name: 'Play again' }).click();
  ok(await demo.getAttribute('data-frame') === '0', 'Play again starts over');

  const and = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  and.on('pageerror', (e) => errors.push(e.message));
  await makeLink(and);
  await and.locator('details.ft-install summary').click();
  await and.locator('.ft-install-steps').waitFor();
  ok(await and.locator('.ft-install-steps li').count() === 2 && await and.locator('.ft-install .idm').count() === 0, 'Android: only the Android steps, no iPhone demo');

  const cz = await (await b.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, userAgent: devices['iPhone SE'].userAgent })).newPage();
  cz.on('pageerror', (e) => errors.push(e.message));
  await makeLink(cz);
  await cz.locator('details.ft-install summary').click();
  ok(await cz.evaluate(() => document.documentElement.scrollWidth) <= 320, '320 px: nothing overflows');

  const r = await (await b.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' })).newPage();
  r.on('pageerror', (e) => errors.push(e.message));
  await makeLink(r);
  await r.locator('details.ft-install summary').click();
  await r.waitForTimeout(3200);
  const rd = r.locator('.ft-install .idm');
  ok(await rd.getAttribute('data-frame') === '0', 'reduced motion: it does not play by itself');
  ok(await r.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.idm')).length) === 0, 'reduced motion: nothing in it animates');
  await rd.getByRole('button', { name: 'Show the next step' }).click();
  ok(await rd.getAttribute('data-frame') === '1', 'reduced motion: a tap still steps through');

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
