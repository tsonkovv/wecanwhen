// A new person's Today fits the phone (QA gate 2026-12-16): no row may make the page wider
// than the screen, or iOS zooms the whole app out. Checks 320, 375 and 390 px in every language.
//   BASE_URL=http://localhost:3000 node e2e/phone-fit.cjs
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch(WIDEST);
  for (const w of [320, 375, 390]) {
    const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width: w, height: 760 }, locale: 'en-GB' });
    const p = await ctx.newPage();
    await p.goto(B + '/app');
    await p.getByLabel('What should we call you?').fill('Pat');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: 'Shifts' }).check({ force: true });
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('button', { name: /^Continue/ }).click();
    await p.getByRole('heading', { name: 'Who is it for?' }).waitFor();
    await p.getByRole('radio', { name: 'Couple' }).check({ force: true });
    await p.getByLabel('Your partner').fill('Robin');
    await p.getByRole('button', { name: /^Create/ }).click();
    await p.waitForSelector('main .today-widget');
    for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
      await p.evaluate((lang) => { const k = 'wcw-prefs'; const v = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...v, language: lang })); }, lang);
      await p.reload();
      await p.waitForSelector('main .quick-add');
      await p.waitForTimeout(500);
      const r = await p.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth }));
      ok(r.iw === w && r.sw <= w, `${lang} at ${w} px: the empty Today fits the screen (layout ${r.iw}, content ${r.sw})`);
    }
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
