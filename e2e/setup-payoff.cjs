// Setup payoff (WCW-117, brain T-056 step 2): each finished setup step gets the
// green done moment on its number in the stepper, and the finished card grows
// into Today (T-060 item C). Reduced motion: no drawing and no grow, same flow.
//   BASE_URL=http://localhost:3000 node e2e/setup-payoff.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

async function run(b, reduced) {
  const tag = reduced ? '[reduced] ' : '';
  const errors = [];
  const p = await (await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', reducedMotion: reduced ? 'reduce' : 'no-preference' })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByLabel('What should we call you?').fill('Sam');
  await p.getByRole('button', { name: '25–34' }).click();
  ok(await p.locator('.moment').count() === 0, `${tag}nothing plays before a step is finished`);

  // Where the moment lands: on step 1's number, where it is once the next step has
  // scrolled back to the top (measuring before Continue read it while the form was
  // scrolled down to the age buttons).
  const at = (i) => p.locator('ol[aria-label="Setup progress"] .astryx-step-indicator').nth(i).boundingBox();
  await p.getByRole('button', { name: 'Continue' }).click();
  if (reduced) {
    await p.waitForTimeout(300);
    ok(await p.locator('.moment').count() === 0, `${tag}no drawn moment`);
  } else {
    const m = p.locator('.moment-done');
    await m.waitFor({ state: 'attached', timeout: 1500 });
    const box = await m.boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const step1 = await at(0);
    ok(Math.abs(cx - (step1.x + step1.width / 2)) < 4 && Math.abs(cy - (step1.y + step1.height / 2)) < 4, 'finishing "You" plays the done moment on its number');
    await m.waitFor({ state: 'detached', timeout: 2000 });
    ok(true, 'and it cleans itself up');
  }

  await p.getByRole('button', { name: 'Skip this one' }).click();
  if (!reduced) {
    await p.locator('.moment-done').waitFor({ state: 'attached', timeout: 1500 });
    ok(true, 'skipping "Work" still moves you on with a done moment');
  }
  await p.getByRole('radio', { name: 'Friends' }).check({ force: true });
  // Watch #main from the moment Create is pressed.
  await p.evaluate(() => {
    window.__grow = false;
    new MutationObserver(() => { if (document.getElementById('main')?.classList.contains('setup-grow')) window.__grow = true; })
      .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await p.getByRole('button', { name: /^Create/ }).click();
  await p.waitForSelector('main .today-widget');
  if (reduced) ok(!(await p.evaluate(() => window.__grow)), `${tag}Today appears with a cut, no grow`);
  else ok(await p.evaluate(() => window.__grow), 'the finished card grows into Today');
  await p.waitForTimeout(800);
  ok(await p.evaluate(() => { const m = document.getElementById('main'); return !m.classList.contains('setup-grow') && !m.style.getPropertyValue('--grow-top'); }), `${tag}nothing is left on the page after the grow`);
  ok(await p.evaluate(() => getComputedStyle(document.getElementById('main')).clipPath) === 'none', `${tag}Today ends fully visible`);

  // A reload of Today never grows again.
  await p.reload();
  await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(100);
  ok(!(await p.evaluate(() => document.getElementById('main').classList.contains('setup-grow'))), `${tag}a reload opens Today without the grow`);
  ok(errors.length === 0, `${tag}no page errors ${errors.join(' | ')}`);
}

(async () => {
  const b = await chromium.launch();
  try {
    await run(b, false);
    await run(b, true);
  } finally {
    await b.close();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
