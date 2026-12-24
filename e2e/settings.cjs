// Settings and personalisation (WCW-035): every choice applies at once, survives
// a reload without a flash (boot script), and changes what the planner shows.
//   BASE_URL=http://localhost:3000 node e2e/settings.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');

  // Every group under one another; Today's Settings button opens them one at a time (e2e/you.cjs).
  await p.goto(B + '/app/settings');
  await p.getByRole('heading', { level: 2, name: 'Features you use' }).waitFor();
  const groups = await p.locator('main section[aria-labelledby] h2').allTextContents();
  ok(groups.join() === 'Your picture,Language,Appearance,Calendar and time,Today and start screen,About you,Features you use', `every group is on one page as well (${groups.join(', ')})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/settings-default.png`, fullPage: true });

  // Accent colour
  const addBg = () => p.$eval('.nav .add', (e) => getComputedStyle(e).backgroundColor);
  const plum = await addBg();
  await p.getByRole('radio', { name: 'Ocean' }).click();
  // The colours cross-fade: the new one is there with the next frame, not in the same tick.
  await p.waitForFunction(() => document.documentElement.dataset.accent === 'ocean', null, { timeout: 2000 });
  ok(true, 'accent applies at once');
  await p.waitForTimeout(300);
  ok((await addBg()) !== plum, 'accent recolours the Add button');
  ok(await p.getByRole('radio', { name: 'Ocean' }).getAttribute('aria-checked') === 'true', 'chosen swatch is marked');

  // Text size
  await p.getByRole('radio', { name: 'Large', exact: true }).click();
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '18px', 'Large text scales the root size to 18 px');

  // Motion
  await p.getByRole('switch', { name: /Reduce motion/ }).click();
  ok(await p.evaluate(() => document.documentElement.dataset.motion) === 'reduced', 'Reduce motion applies at once');

  // Clock and week start
  // Large text can turn a segmented control into a Selector when its words don't fit (FitSegmented).
  const pickClock = async (name) => {
    if (await p.getByRole('radio', { name }).count()) return p.getByRole('radio', { name }).click();
    await p.getByRole('combobox', { name: 'Clock' }).click();
    await p.getByRole('option', { name }).click();
  };
  await pickClock('24-hour');
  ok(await p.getByText(/Times look like 18:30/).isVisible(), '24-hour clock in the preview');
  await pickClock('12-hour');
  ok(await p.getByText(/Times look like 6:30\s?pm/i).isVisible(), '12-hour clock in the preview');
  await p.getByRole('combobox', { name: /Week starts on/ }).click();
  await p.getByRole('option', { name: 'Sunday' }).click();
  await p.waitForTimeout(300);
  ok(await p.getByText(/Next week starts Sun/).isVisible(), 'week start preview follows the choice');

  // Features and Today cards
  await p.getByRole('switch', { name: /Shopping list/ }).click();
  await p.getByRole('switch', { name: /Coming up this week/ }).click();

  // Start screen
  await p.getByRole('combobox', { name: /Open the app on/ }).click();
  await p.getByRole('option', { name: 'Calendar' }).click();
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/settings-changed.png`, fullPage: true });

  // Reload: everything kept, applied before hydration
  await p.reload();
  const attrs = await p.evaluate(() => ({ a: document.documentElement.dataset.accent, t: document.documentElement.dataset.text, m: document.documentElement.dataset.motion }));
  ok(attrs.a === 'ocean' && attrs.t === 'l' && attrs.m === 'reduced', 'choices survive a reload');

  // Calendar uses the week start
  await p.goto(B + '/app/calendar');
  await p.waitForSelector('.weekday-name');
  ok((await p.$$eval('.weekday-name', (e) => e.map((x) => x.textContent)))[0] === 'S', 'calendar week starts on Sunday');

  // Today without Shopping and Coming up; Add without Shopping
  await p.goto(B + '/app');
  await p.waitForSelector('.nav');
  ok(!(await p.getByRole('heading', { name: 'Shopping' }).count()), 'Today hides the switched-off Shopping list');
  ok(!(await p.getByRole('heading', { name: 'Coming up' }).count()), 'Today hides Coming up');
  ok(await p.getByRole('heading', { name: 'To do' }).isVisible(), 'Today keeps To do');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByRole('heading', { name: 'Add something' }).waitFor();
  ok(!(await p.getByRole('button', { name: /^Shopping:/ }).count()) && await p.getByRole('button', { name: /^Task:/ }).isVisible(), 'Add hides Shopping');
  await p.keyboard.press('Escape');

  // A space opens on a tab that is still on (the personal space would open on Shopping)
  await p.goto(B + '/app/spaces');
  await p.locator('a[href*="space?id="]').first().waitFor();
  const href = await p.$eval('a[href*="space?id="]', (a) => a.getAttribute('href'));
  await p.goto(B + href);
  await p.getByText('Tasks', { exact: true }).first().waitFor();
  ok(!(await p.locator('main').getByText('Shopping', { exact: true }).count()), 'space opens on Tasks, with no Shopping tab');

  // Start screen: a new launch opens Calendar; tapping Today later stays on Today
  const p2 = await ctx.newPage();
  await p2.goto(B + '/app?source=pwa');
  await p2.waitForURL('**/app/calendar', { timeout: 5000 });
  ok(true, 'a new launch opens on Calendar');
  await p2.getByRole('link', { name: 'Today' }).click();
  await p2.waitForTimeout(800);
  ok(new URL(p2.url()).pathname === '/app', 'Today tab still opens Today in the same session');

  // Dark screenshot and reset
  await p.goto(B + '/app/settings');
  await p.evaluate(() => { localStorage.setItem('wcw-theme', 'dark'); });
  await p.reload();
  await p.waitForTimeout(500);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/settings-dark.png`, fullPage: true });
  await p.getByRole('button', { name: 'Reset all settings' }).click();
  await p.waitForTimeout(200);
  ok(await p.evaluate(() => !document.documentElement.dataset.accent && !document.documentElement.dataset.text && !document.documentElement.dataset.motion), 'Reset all settings returns to defaults');
  ok(await p.getByText('Settings reset').first().isVisible(), 'reset offers Undo');

  // No age is kept (WCW-D102): an age range saved by an older build is removed from the device, and Settings doesn't ask.
  await p.evaluate(() => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), ageRange: '35-44' })));
  await p.reload();
  await p.waitForTimeout(500);
  ok(await p.evaluate(() => !(localStorage.getItem('wcw-prefs') || '').includes('ageRange')), 'an age range saved by an older build is removed from the device');
  ok(await p.getByText('Age range').count() === 0, 'Settings has no age question');
  ok(await p.title() === 'Settings · WeCanWhen', 'Settings has its own tab title');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
