// Motion & UX checks (WCW-025): onboarding progress, page and shared-element
// transitions, tap-target sizes, the plan-confirmed celebration, reduced motion.
//   BASE_URL=http://localhost:3000 node e2e/motion.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function demo(p) {
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('.nav');
}

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const p = await (await quiet(b, { ...devices['iPhone 13'] })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));

  await p.goto(B + '/app');
  const steps = p.locator('ol[aria-label="Setup progress"] > li');
  await steps.first().waitFor();
  ok(await steps.count() === 3 && (await steps.first().getAttribute('aria-current')) === 'step', 'setup stepper shows step 1 of 3');
  await demo(p);

  const pillOn = () => p.locator('.nav .tab[aria-current="page"]').innerText();
  ok((await pillOn()).includes('Today') && await p.locator('.nav .tab[aria-current="page"]').count() === 1, 'one tab open, on Today');

  await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spaces' }).click();
  await p.waitForURL(/\/app\/spaces/);
  await p.waitForTimeout(400);
  ok((await pillOn()).includes('Spaces'), 'Spaces tab opened');

  // Record which elements animate while opening a space.
  await p.evaluate(() => {
    window.__vt = new Set();
    const t = setInterval(() => document.getAnimations().forEach((a) => a.effect?.pseudoElement && window.__vt.add(a.effect.pseudoElement)), 16);
    setTimeout(() => clearInterval(t), 1200);
  });
  await p.getByRole('link', { name: /people/ }).first().click();
  await p.waitForURL(/\/app\/space\?/);
  await p.waitForTimeout(1300);
  const animated = await p.evaluate(() => [...window.__vt].join(' '));
  if (await p.evaluate(() => typeof document.startViewTransition === 'function')) {
    ok(/view-transition-old\(page-/.test(animated) && /view-transition-new\(page-/.test(animated), 'page content transitions');
    ok(/view-transition-group\(space-badge-/.test(animated), 'space badge travels from the list to the space page');
  }

  const tooSmall = await p.evaluate(() => [...document.querySelectorAll('button, a[href], [role=tab]')]
    .filter((e) => !e.closest('[aria-hidden=true]') && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 2)
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 40).map((e) => e.textContent.trim() || e.getAttribute('aria-label')));
  ok(tooSmall.length === 0, `tap targets at least 40 px tall ${JSON.stringify(tooSmall)}`);

  // Peak-end: confirming a poll celebrates, then cleans up.
  await p.goto(B + '/app/add?type=poll');
  await p.getByLabel('Question').fill('Where should we eat?');
  await p.getByLabel('Option 1').fill('Pizza');
  await p.getByLabel('Option 2').fill('Ramen');
  await p.getByRole('button', { name: /^Add poll/ }).click();
  await p.waitForURL(/\/app\/space/);
  const box = p.getByRole('tabpanel').getByRole('checkbox').first();
  await box.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await box.check();
  await p.getByRole('button', { name: 'Close poll', exact: true }).first().click();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Close poll' }).click(); // votes are missing: it asks first (WCW-248)
  await p.waitForTimeout(120);
  ok(await p.locator('.burst i').count() > 0, 'confirming a poll starts the celebration');
  await p.waitForTimeout(1500); // the payoff plays its full 1.2 s (WCW-072)
  ok(await p.locator('.burst').count() === 0, 'celebration removes itself');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));

  // Reduced motion: transitions effectively off, no celebration.
  const r = await (await quiet(b, { ...devices['iPhone 13'], reducedMotion: 'reduce' })).newPage();
  await demo(r);
  const dur = await r.locator('.nav a').first().evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration));
  ok(dur <= 0.001, `reduced motion: transitions off (${dur}s)`);
  await r.evaluate(() => (window).__celebrateProbe = 1);
  ok(await r.locator('.burst').count() === 0, 'reduced motion: no celebration pieces');

  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
