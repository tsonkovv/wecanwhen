// Highlight tour and What's new (WCW-034): the tour follows first-run setup and
// spotlights the real tab-bar items, can be skipped and replayed from Settings, and an
// update shows its highlights once. Also: reduced motion, desktop layout.
//   BASE_URL=http://localhost:3000 node e2e/guide.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const SHOTS = process.env.SCREENSHOT_DIR;

const holeOn = async (p, selector) => {
  await p.waitForTimeout(600); // the window glides to its target
  return p.evaluate((sel) => {
    const h = document.querySelector('.guide-hole').getBoundingClientRect();
    const t = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0)?.getBoundingClientRect();
    if (!t) return false;
    const cx = (r) => r.left + r.width / 2, cy = (r) => r.top + r.height / 2;
    return Math.abs(cx(h) - cx(t)) < 3 && Math.abs(cy(h) - cy(t)) < 3 && h.width > t.width;
  }, selector);
};
const guideState = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-guide') || 'null'));

(async () => {
  const b = await chromium.launch();
  const errors = [];

  // 1. New person: setup (demo), then the tour.
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  ok(await p.getByRole('dialog', { name: 'Tour of WeCanWhen' }).count() === 0, 'no tour during setup');
  await p.getByRole('button', { name: /demo data/i }).click();
  const tour = p.getByRole('dialog', { name: 'Tour of WeCanWhen' });
  await tour.waitFor({ timeout: 5000 });
  // WCW-205 (Muse item 14): no Home Screen card in the tour any more; it comes on Today after the
  // first overlap or kept plan (e2e/install-aha.cjs). The phone tour is Today, Add, Calendar.
  ok(await tour.getByRole('heading', { name: 'Put it on your Home Screen' }).count() === 0, 'phone: the tour has no install card (WCW-205: install only after the aha)');
  ok(await tour.getByText(/^1 of 3$/).isVisible(), 'the tour is 3 cards at most (funnel brief 2026-12-19)');
  ok(await p.evaluate(() => document.activeElement?.classList.contains('guide-card')), 'focus moves into the card');
  ok(await holeOn(p, '[data-tour="nav-today"]'), 'phone: the first card spotlights the Today tab');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/guide-tour-today.png` });
  // Closing the app mid-tour: the next start offers the tour again, never "What's new".
  await p.reload();
  await tour.waitFor({ timeout: 5000 });
  ok(await p.getByRole('dialog', { name: 'What’s new' }).count() === 0, 'an unfinished tour comes back, not What’s new');
  ok(await holeOn(p, '[data-tour="nav-today"]'), 'it starts again on the Today tab');
  await tour.getByRole('button', { name: /^(Show me|Next)$/ }).click();
  ok(await holeOn(p, '[data-tour="add"]'), 'step 2 spotlights the Add button');
  await p.keyboard.press('ArrowLeft');
  ok(await holeOn(p, '[data-tour="nav-today"]'), 'left arrow goes back');
  await p.keyboard.press('ArrowRight');
  ok(await holeOn(p, '[data-tour="add"]'), 'right arrow goes forward');
  const box = await p.locator('.guide-card').boundingBox();
  const vp = p.viewportSize();
  ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width && box.y + box.height <= vp.height, 'card stays on screen');
  await tour.getByRole('button', { name: 'Next' }).click();
  ok(await holeOn(p, '[data-tour="nav-calendar"]'), 'step 3 spotlights Calendar');
  await tour.getByRole('button', { name: 'Done' }).click();
  ok(await tour.count() === 0, 'Done closes the tour');
  const st = await guideState(p);
  ok(st?.tourDone === true && /^\d+\.\d+\.\d+$/.test(st.seen), 'finishing records the tour and current highlights as seen');
  await p.reload();
  await p.waitForSelector('.nav');
  await p.waitForTimeout(1600);
  ok(await p.getByRole('dialog').count() === 0, 'nothing shows again on the next start');

  // 2. Replay from Settings, the button on Today; Escape skips.
  await p.locator('main').getByRole('link', { name: 'Settings', exact: true }).click();
  await p.waitForURL(/\/app\/you/);
  await p.getByRole('button', { name: /Take the tour/ }).click();
  await tour.waitFor();
  ok(true, 'tour replays from Settings');
  await p.keyboard.press('Escape');
  ok(await tour.count() === 0, 'Escape skips the tour');
  await p.getByRole('button', { name: /What’s new/ }).click();
  const news = p.getByRole('dialog', { name: 'What’s new' });
  await news.waitFor();
  ok(await news.getByRole('heading', { name: /What’s new/ }).isVisible(), 'What’s new replays from Settings');
  await news.getByRole('button', { name: 'Skip' }).click();
  ok(await news.count() === 0, 'Skip closes What’s new');

  // 3. An update: highlights newer than the last seen version show once, and can open their page.
  await p.evaluate(() => localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '0.0.1' })));
  await p.goto(B + '/app');
  await news.waitFor({ timeout: 5000 });
  ok(true, 'an update shows What’s new on the next start');
  await news.getByRole('button', { name: 'Show me' }).click();
  for (const [target, what] of [['add', 'where a receipt starts'], ['nav-budget', 'where categories are']]) {
    ok(await holeOn(p, `[data-tour="${target}"]`), `the newest highlights first: it spotlights ${what}`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/guide-news-${target}.png` });
    await news.getByRole('button', { name: 'Next' }).click();
  }
  await p.waitForURL(/\/app\/budget/);
  ok(await holeOn(p, '[data-tour="spend-goals"]') && await news.getByRole('heading', { name: 'Spend goals' }).isVisible(), 'a highlight opens its page and spotlights the change (without Pro: where it would be)');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/guide-news-spend-goals.png` });
  await news.getByRole('button', { name: 'Next' }).click();
  await p.waitForURL((u) => u.pathname === '/app' || u.pathname === '/app/');
  ok(await holeOn(p, '[data-tour="settings"]'), 'then what the release before brought, and it spotlights it');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/guide-whats-new.png` });
  await p.keyboard.press('Escape');
  await p.goto(B + '/app');
  await p.waitForSelector('.nav');
  await p.waitForTimeout(1600);
  ok(await p.getByRole('dialog').count() === 0, 'skipped highlights don’t come back');

  // 4. A device with no record is a new person: the short tour, never a What's new list.
  await p.evaluate(() => localStorage.removeItem('wcw-guide'));
  await p.reload();
  await tour.waitFor({ timeout: 5000 });
  ok(await news.count() === 0, 'no record: the short tour, not What’s new');
  await p.keyboard.press('Escape');
  await ctx.close();

  // 5. Reduced motion and desktop: no animation, spotlight on the side bar.
  const r = await (await b.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })).newPage();
  r.on('pageerror', (e) => errors.push(e.message));
  await r.goto(B + '/app');
  await r.getByRole('button', { name: /demo data/i }).click();
  const rt = r.getByRole('dialog', { name: 'Tour of WeCanWhen' });
  await rt.waitFor({ timeout: 5000 });
  ok(await holeOn(r, '[data-tour="nav-today"]'), 'desktop: spotlight on the side bar');
  const moving = await r.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.guide')).length);
  ok(moving === 0, 'reduced motion: the guide does not animate');
  await rt.getByRole('button', { name: 'Skip' }).click();

  await r.context().close();

  // 6. Opened from the Home Screen: the landing page goes straight to the planner, and the tour has no install card.
  const hs = await b.newContext({ ...devices['iPhone 13'] });
  await hs.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
  const h = await hs.newPage();
  h.on('pageerror', (e) => errors.push(e.message));
  await h.goto(B + '/');
  await h.waitForURL(/\/app(\?|$)/, { timeout: 5000 });
  ok(true, 'Home Screen launch of / opens /app');
  await h.getByRole('button', { name: /demo data/i }).click();
  const ht = h.getByRole('dialog', { name: 'Tour of WeCanWhen' });
  await ht.waitFor({ timeout: 5000 });
  ok(await ht.getByText(/^1 of 3$/).isVisible() && await ht.getByRole('heading', { name: 'Put it on your Home Screen' }).count() === 0, 'installed: the tour skips the install card');
  await ht.getByRole('button', { name: 'Skip' }).click();
  await hs.close();

  // 7. Value first (funnel brief 2026-12-19): a new person sees no tour or install ask until their first plan.
  const n = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  n.on('pageerror', (e) => errors.push(e.message));
  await n.goto(B + '/app');
  await n.getByLabel('What should we call you?').fill('Sam');
  await n.getByRole('button', { name: 'Continue' }).click();
  await n.getByRole('button', { name: /^Skip, I/ }).click();
  await n.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await n.getByRole('button', { name: 'Start planning' }).click();
  await n.waitForSelector('.nav');
  await n.waitForTimeout(1800);
  ok(await n.getByRole('dialog').count() === 0, 'no tour and no install card before the first plan');
  await n.evaluate(() => localStorage.setItem('wcw-funnel', JSON.stringify(['first_plan'])));
  await n.reload();
  await n.getByRole('dialog', { name: 'Tour of WeCanWhen' }).waitFor({ timeout: 5000 });
  ok(true, 'after the first plan the short tour comes');
  await n.context().close();

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
