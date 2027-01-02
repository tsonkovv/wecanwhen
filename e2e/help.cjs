// Help and space download (WCW-206, Muse queue item 15): Settings → Help, answers by topic,
// search in the reader's language with accents ignored, support email with the app version,
// Download this space as JSON from Space settings (this device only, no upload).
// EN + CS, phone 390 px and 320 px, dark, desktop. Fictional data only.
//   BASE_URL=http://localhost:3000 node e2e/help.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const phone = { ...devices['iPhone 13'] };
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const b = await chromium.launch();
  const errors = [];
  for (const [lang, locale] of [['en', 'en-GB'], ['cs', 'cs-CZ']]) {
    const ctx = await quiet(b, { ...phone, locale, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    const t = lang === 'en'
      ? { help: 'Help', search: 'Search help', refundQ: 'Can I get a refund?', cancelQ: 'How do I cancel Pro?', fold: 'unsubscribe', splitWords: 'split bill', splitQ: 'How do I split a bill?', none: 'No answer for that yet', email: 'Email support', settings: 'Space settings', dl: 'Download this space', people: 'People' }
      : { help: 'Nápověda', search: 'Hledat v nápovědě', refundQ: 'Můžu dostat peníze zpět?', cancelQ: 'Jak zruším Pro?', fold: 'zrusit', splitWords: 'rozdelit ucet', splitQ: 'Jak rozdělím účet?', none: 'Na tohle zatím odpověď nemáme', email: 'Napsat podpoře', settings: 'Nastavení prostoru', dl: 'Stáhnout tento prostor', people: 'Lidé' };

    // A device with demo data (fictional), then Settings → Help
    await p.goto(B + '/app');
    await p.getByRole('button', { name: /demo data|ukázkov/i }).click();
    await p.waitForSelector('main .today-widget');
    await p.goto(B + '/app/settings');
    await p.getByRole('link', { name: new RegExp(`^${t.help}`) }).click();
    await p.waitForURL(/\/app\/help/);
    await p.getByRole('heading', { level: 1, name: t.help }).waitFor();
    ok(await p.getByText(t.refundQ).isVisible(), `${lang}: answers listed by topic`);
    if (SHOTS) { await p.waitForTimeout(2500); await p.screenshot({ path: `${SHOTS}/help-${lang}-390.png`, fullPage: true }); }

    // Open an answer: the refund one links to the terms
    await p.getByText(t.refundQ).click();
    await p.getByTestId('help-pro-refund').waitFor();
    ok((await p.getByTestId('help-pro-refund').innerText()).includes('support@wecanwhen.app'), `${lang}: refund answer names the support email`);
    ok(await p.getByTestId('help-pro-refund').getByRole('link').getAttribute('href') === '/terms#refunds', `${lang}: refund answer links to the refund rules`);

    // Search: accents and case ignored, extra search words count
    const box = p.getByRole('searchbox', { name: t.search });
    await box.fill(t.fold);
    await p.getByText(t.cancelQ).waitFor();
    ok(await p.getByTestId('help-pro-cancel').isVisible(), `${lang}: "${t.fold}" finds the cancel answer, opened`);
    if (SHOTS) await p.waitForTimeout(800);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/help-${lang}-search-390.png`, fullPage: true });
    // Splitting a bill (WCW-244): Plamen looked for it everywhere, so Help knows it too.
    await box.fill(t.splitWords);
    await p.getByText(t.splitQ).waitFor();
    ok(await p.getByTestId('help-costs-split').isVisible(), `${lang}: "${t.splitWords}" finds how to split a bill, opened`);
    await box.fill('zzqx');
    await p.getByText(t.none).waitFor();
    const mail = await p.getByRole('link', { name: t.email }).first().getAttribute('href');
    ok(/^mailto:support@wecanwhen\.app\?subject=/.test(mail), `${lang}: no result offers the support email`);
    ok(/&body=.+/.test(mail) && decodeURIComponent(mail).includes(lang === 'en' ? 'App version' : 'Verze aplikace'), `${lang}: support email carries the app version`);

    // Download this space (on this device)
    const id = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.kind !== 'personal').id);
    await p.goto(`${B}/app/space?id=${id}&tab=people`);
    if (SHOTS) await p.waitForTimeout(2500);
    await p.getByRole('button', { name: new RegExp(t.settings) }).click();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: t.dl }).click()]);
    ok(/^wecanwhen-space-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), `${lang}: Download this space saves a dated JSON file`);
    const data = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
    const all = JSON.parse(await p.evaluate(() => localStorage.getItem('wcw-data-v1')));
    const others = all.events.filter((e) => e.spaceId !== id).map((e) => e.id);
    ok(data.format === 'wecanwhen-space' && data.space.id === id && data.plans.every((e) => e.spaceId === id) && !data.plans.some((e) => others.includes(e.id)), `${lang}: file holds only that space`);
    if (SHOTS) { await p.getByRole('button', { name: t.dl }).scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/space-download-${lang}-390.png` }); }
    await ctx.close();

    // 320 px dark and desktop
    for (const [name, opts] of [
      ['320-dark', { viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: devices['iPhone SE'].userAgent, colorScheme: 'dark' }],
      ['desktop', { viewport: { width: 1280, height: 900 } }],
    ]) {
      const c = await quiet(b, { ...opts, locale });
      const q = await c.newPage();
      q.on('pageerror', (e) => errors.push(e.message));
      await q.goto(B + '/app');
      await q.getByRole('button', { name: /demo data|ukázkov/i }).click();
      await q.waitForSelector('main .today-widget');
      await q.goto(B + '/app/help');
      await q.getByRole('heading', { level: 1, name: t.help }).waitFor();
      ok(await fits(q), `${lang} ${name}: Help fits the screen`);
      if (SHOTS) { await q.waitForTimeout(2500); await q.screenshot({ path: `${SHOTS}/help-${lang}-${name}.png`, fullPage: true }); }
      await c.close();
    }
  }
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
