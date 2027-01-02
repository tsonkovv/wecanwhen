// WCW-204 (Muse queue item 13): Free Together example overlap, rota templates and ideas search.
// Example: labelled, filled overlap with a best bet, one tap back to an EMPTY own link. Templates:
// "From my rota" fills the week (2-2-3 default; 12 h nights), never the night column, every block
// still tappable, the link is made from it. Ideas: typing finds library ideas (accents ignored in
// Czech). EN + CS, phone 390/320 + desktop, dark; counter steps; nothing sent about the rota.
//   BASE_URL=http://localhost:3000 node e2e/sample-templates.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const cs = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/lib/i18n/messages/cs.json'), 'utf8'));
const LANGS = [['en', 'en-GB', (k) => k], ['cs', 'cs-CZ', (k) => cs[k] || k]];

async function open(b, opts, locale) {
  const ctx = await quiet(b, { ...opts, locale, timezoneId: 'Europe/Prague' }, { early: true });
  const counts = [];
  await ctx.route('**/rest/v1/rpc/count_together_step', (route) => { counts.push(JSON.parse(route.request().postData() || '{}').p_step); route.fulfill({ status: 204, body: '' }); });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, counts, errors };
}
const marked = (p) => p.locator('.ft-bar .ft-muted').innerText();
const nightFree = (p) => p.evaluate(() => [...document.querySelectorAll('.ft-grid .ft-row:not(.ft-head)')].some((r) => {
  const cells = r.querySelectorAll('[aria-pressed]');
  return cells[3] && cells[3].getAttribute('aria-pressed') === 'true';
}));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();

  for (const [lang, locale, t] of LANGS) {
    // ---------- the example ----------
    const A = await open(b, devices['iPhone 13'], locale);
    await A.p.goto(B + '/t');
    await A.p.locator('form.ft-form').waitFor();
    await A.p.getByTestId('sample-open').click();
    const s = A.p.getByTestId('sample');
    await s.waitFor();
    ok(await s.locator('.ft-sample-badge').innerText().then((x) => x.toLowerCase() === t('Example').toLowerCase()), `${lang}: the example is labelled "${t('Example')}"`);
    ok(await s.getByText(t('Example: office hours')).isVisible() && await s.getByText(t('Example: 12 h nights, 4 on 4 off')).isVisible(), `${lang}: both example weeks are named as examples, no personal names`);
    ok((await s.locator('.ft-bestbet-when').innerText()).length > 3, `${lang}: example shows a best bet: "${await s.locator('.ft-bestbet-when').innerText()}"`);
    ok(await s.locator('.ft-grid').isVisible(), `${lang}: filled overlap grid on screen`);
    await A.p.waitForTimeout(900);
    await A.p.screenshot({ path: `${SHOTS}/wcw-204-sample-${lang}-390.png`, fullPage: true });
    await A.p.getByTestId('sample-mine').click();
    await A.p.locator('form.ft-form').waitFor();
    ok(/Nothing marked|Zatím nic/.test(await marked(A.p)) || !(await A.p.locator('.ft-grid [aria-pressed="true"]').count()), `${lang}: "${t('Make my own link')}" opens an empty week (nothing of the example carried over)`);

    // ---------- rota template ----------
    await A.p.getByTestId('rota-open').click();
    const panel = A.p.getByTestId('rota-fill');
    await panel.waitFor();
    ok((await panel.locator('select').first().inputValue()) === 'pitman', `${lang}: 2-2-3 is the first template ("${t('Pitman 2-2-3')}")`);
    await A.p.waitForTimeout(300);
    await A.p.screenshot({ path: `${SHOTS}/wcw-204-rota-${lang}-390.png`, fullPage: true });
    await panel.getByRole('button', { name: t('Fill my week') }).click();
    const pitman = await A.p.locator('.ft-grid [aria-pressed="true"]').count();
    ok(pitman >= 7 && pitman <= 13, `${lang}: 2-2-3 filled ${pitman} blocks`);
    ok(!(await nightFree(A.p)), `${lang}: no night block marked`);
    await A.p.getByTestId('rota-open').click();
    await panel.locator('select').first().selectOption('4on4off-night');
    await panel.getByRole('button', { name: t('Fill my week') }).click();
    const nights = await A.p.locator('.ft-grid [aria-pressed="true"]').count();
    ok(nights > 0 && nights !== pitman, `${lang}: 12 h nights refills the week (${nights} blocks)`);
    // It asks for the day the whole pattern began, which is what it counts from (WCW-258): four days ago is the first of three shifts.
    await A.p.getByTestId('rota-open').click();
    await panel.locator('select').first().selectOption('pitman');
    await panel.getByLabel(t('Day this pattern last started')).selectOption({ index: 4 });
    await panel.getByRole('button', { name: t('Fill my week') }).click();
    const perDay = await A.p.evaluate(() => [...document.querySelectorAll('.ft-grid .ft-row:not(.ft-head)')].map((r) => r.querySelectorAll('[aria-pressed="true"]').length));
    ok(perDay.join(' ') === '1 1 1 3 3 1 1', `${lang}: 2-2-3 that began four days ago: three shifts, two days off, two shifts (${perDay.join(' ')})`);
    await A.p.getByTestId('rota-open').click();
    await panel.locator('select').first().selectOption('4on4off-night');
    await panel.getByLabel(t('Day this pattern last started')).selectOption({ index: 0 });
    await panel.getByRole('button', { name: t('Fill my week') }).click();
    // still editable: tap one marked block off
    await A.p.locator('.ft-grid [aria-pressed="true"]').first().click();
    ok((await A.p.locator('.ft-grid [aria-pressed="true"]').count()) === nights - 1, `${lang}: blocks stay tappable after a template`);

    // ---------- ideas search ----------
    const box = A.p.getByLabel(t('Add an idea'));
    await box.fill(lang === 'cs' ? 'snida' : 'bo');
    const m = A.p.getByTestId('idea-matches');
    await m.waitFor();
    const first = (await m.locator('button').first().innerText()).trim();
    ok(lang === 'cs' ? first === cs['Breakfast'] : /^Bo/.test(first), `${lang}: typing finds "${first}"${lang === 'cs' ? ' (accents ignored)' : ''}`);
    await m.locator('button').first().click();
    ok(await A.p.locator('.ft-idea.is-mine').filter({ hasText: first }).count() === 1, `${lang}: tapping a match adds it`);
    await A.p.screenshot({ path: `${SHOTS}/wcw-204-ideas-${lang}-390.png`, fullPage: false });

    // ---------- the link is made from the template ----------
    await A.p.getByLabel(t('Your name')).fill('Robin');
    await A.p.getByRole('button', { name: t('Get my link') }).click();
    await A.p.locator('.ft-kicker', { hasText: t('Your link is ready') }).waitFor();
    ok(true, `${lang}: link made from a template week`);
    const steps = A.counts;
    if (steps.length) {
      for (const st of ['sample_view', 'sample_convert', 'template_use', 'idea_search', 'link_made']) ok(steps.includes(st), `${lang}: counted ${st}`);
      ok(steps.every((x) => /^[a-z_]+$/.test(x)), `${lang}: only step names reach the counter`);
    } else console.log('· counter not configured in this build: steps not checked');
    ok(!A.errors.length, `${lang}: no page errors ${A.errors.join(' | ')}`);
    await A.ctx.close();

    // ---------- 320 px, dark, desktop ----------
    const S = await open(b, { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: 'dark' }, locale);
    await S.p.goto(B + '/t?example');
    await S.p.getByTestId('sample').waitFor();
    const wide = await S.p.evaluate(() => document.documentElement.scrollWidth);
    ok(wide <= 320, `${lang}: example fits 320 px (${wide})`);
    await S.p.waitForTimeout(900);
    await S.p.screenshot({ path: `${SHOTS}/wcw-204-sample-${lang}-320-dark.png`, fullPage: true });
    await S.p.getByTestId('sample-mine').click();
    await S.p.getByTestId('rota-open').click();
    await S.p.getByTestId('rota-fill').waitFor();
    const wide2 = await S.p.evaluate(() => document.documentElement.scrollWidth);
    ok(wide2 <= 320, `${lang}: rota panel fits 320 px (${wide2})`);
    await S.p.getByTestId('rota-fill').screenshot({ path: `${SHOTS}/wcw-204-rota-${lang}-320-dark.png` });
    await S.ctx.close();

    const D = await open(b, { viewport: { width: 1280, height: 900 } }, locale);
    await D.p.goto(B + '/t?example');
    await D.p.getByTestId('sample').waitFor();
    await D.p.waitForTimeout(900);
    await D.p.screenshot({ path: `${SHOTS}/wcw-204-sample-${lang}-desktop.png`, fullPage: true });
    await D.ctx.close();
  }

  // ---------- reduced motion: the example is the finished picture ----------
  const R = await open(b, { ...devices['iPhone 13'], reducedMotion: 'reduce' }, 'en-GB');
  await R.p.goto(B + '/t?example');
  await R.p.getByTestId('sample').waitFor();
  ok(await R.p.locator('.ft-grid').isVisible(), 'reduced motion: example grid shows');
  await R.ctx.close();

  await b.close();
  console.log('sample-templates: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
