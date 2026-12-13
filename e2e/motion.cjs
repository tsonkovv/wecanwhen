// Motion & UX checks (WCW-025): onboarding progress, page and shared-element
// transitions, tap-target sizes, the plan-confirmed celebration, reduced motion.
//   BASE_URL=http://localhost:3000 node e2e/motion.cjs
const { chromium, devices } = require('playwright');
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
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));

  await p.goto(B + '/app');
  ok(await p.locator('.progress[role=progressbar] i.on').count() === 1, 'onboarding progress shows step 1 of 3');
  await demo(p);

  const pillOn = () => p.locator('.nav a:has(.nav-pill)').innerText();
  ok((await pillOn()).includes('Today') && await p.locator('.nav-pill').count() === 1, 'one tab pill, on Today');

  await p.getByRole('link', { name: 'Spaces' }).click();
  await p.waitForURL(/\/app\/spaces/);
  await p.waitForTimeout(400);
  ok((await pillOn()).includes('Spaces'), 'tab pill moved to Spaces');

  // Record which elements animate while opening a space.
  await p.evaluate(() => {
    window.__vt = new Set();
    const t = setInterval(() => document.getAnimations().forEach((a) => a.effect?.pseudoElement && window.__vt.add(a.effect.pseudoElement)), 16);
    setTimeout(() => clearInterval(t), 1200);
  });
  await p.locator('.list a.card').filter({ hasText: /people/ }).first().click();
  await p.waitForURL(/\/app\/space\?/);
  await p.waitForTimeout(1300);
  const animated = await p.evaluate(() => [...window.__vt].join(' '));
  if (await p.evaluate(() => typeof document.startViewTransition === 'function')) {
    ok(/view-transition-group\(page\)/.test(animated), 'page content transitions');
    ok(/view-transition-group\(space-badge-/.test(animated), 'space badge travels from the list to the space page');
  }

  const tooSmall = await p.evaluate(() => [...document.querySelectorAll('.icon-btn, .btn, .nav a')]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 40).map((e) => e.textContent.trim() || e.getAttribute('aria-label')));
  ok(tooSmall.length === 0, `tap targets at least 40 px tall ${JSON.stringify(tooSmall)}`);

  // Peak-end: confirming a poll celebrates, then cleans up.
  await p.getByRole('link', { name: 'Add' }).click();
  await p.waitForURL(/\/app\/add/);
  await p.getByRole('tab', { name: /Poll/ }).click();
  await p.getByLabel('Question').fill('Where should we eat?');
  await p.getByLabel('Option 1').fill('Pizza');
  await p.getByLabel('Option 2').fill('Ramen');
  await p.getByRole('button', { name: /Create|Add|Save/ }).last().click();
  await p.waitForURL(/\/app\/space/);
  await p.getByRole('tab', { name: 'Polls' }).click();
  await p.locator('.poll-vote').first().click();
  await p.getByRole('button', { name: /^Confirm/ }).first().click();
  await p.waitForTimeout(120);
  ok(await p.locator('.burst i').count() > 0, 'confirming a poll starts the celebration');
  await p.waitForTimeout(1000);
  ok(await p.locator('.burst').count() === 0, 'celebration removes itself');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));

  // Reduced motion: transitions effectively off, no celebration.
  const r = await (await b.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' })).newPage();
  await demo(r);
  const dur = await r.locator('.nav a').first().evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration));
  ok(dur <= 0.001, `reduced motion: transitions off (${dur}s)`);
  await r.evaluate(() => document.querySelector('.btn')?.click());
  ok(await r.locator('.burst').count() === 0, 'reduced motion: no celebration pieces');

  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
