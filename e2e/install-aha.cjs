// Home Screen install after the aha (WCW-205, Muse queue item 14):
//  - never before value: no card on Today and no row on a Free Together link nobody answered yet,
//    and no install card in the first-run tour (e2e/guide.cjs);
//  - after an overlap on a Free Together result: one card on Today, and the row on /t once it is kept here (WCW-252);
//  - each browser gets its own steps (no Safari steps in Chrome, Safari's demo only in Safari);
//  - Not now waits (Undo puts it back); computers that can't install never see it;
//  - offline: Today opens from the phone with its next time together, no network at all.
// EN + CS, iPhone 390 px, 320 px, dark. Dummy names only.
//   BASE_URL=http://localhost:3000 node e2e/install-aha.cjs
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { appCached } = require('./offline-ready.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const LOG = process.env.OFFLINE_LOG;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const logLines = [];
const note = (m) => { logLines.push(`${new Date().toISOString()} ${m}`); console.log('  ·', m); };

const CS = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/lib/i18n/messages/cs.json'), 'utf8'));
const EVENINGS = [1 * 4 + 2, 3 * 4 + 2, 6 * 4 + 2];
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';

async function phone(b, opts, { blockAha = false, aha = false } = {}) {
  const ctx = await b.newContext(opts);
  await ctx.route('**/rest/v1/rpc/count_together_step', (r) => r.fulfill({ status: 204, body: '' }));
  await ctx.route('**/rest/v1/rpc/count_funnel_step', (r) => r.fulfill({ status: 204, body: '' }));
  await ctx.addInitScript(([blockAha, aha]) => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    try {
      if (!localStorage.getItem('wcw-guide')) localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '9999.0.0' }));
      if (!localStorage.getItem('wcw-tips')) localStorage.setItem('wcw-tips', JSON.stringify({ seen: [], tried: [], lastAt: 0, off: true }));
      // "Overlap seen today" already counted: Today's countdown then gives no aha, so the card must stay away.
      if (blockAha && !localStorage.getItem('wcw-funnel-day')) localStorage.setItem('wcw-funnel-day', JSON.stringify({ overlap_shown: today }));
      if (aha && !localStorage.getItem('wcw-install')) localStorage.setItem('wcw-install', JSON.stringify({ aha: today, notNow: 0 }));
    } catch {}
  }, [blockAha, aha]);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function demoToday(p) {
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data|ukázkov/i }).click();
  await p.getByTestId('countdown').waitFor({ timeout: 10000 });
  await p.waitForTimeout(800);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();

  for (const [lang, locale] of [['en', 'en-GB'], ['cs', 'cs-CZ']]) {
    const t = (k) => (lang === 'cs' && CS[k]) || k;
    const brand = (k) => t(k).replace('{brand}', 'WeCanWhen');
    const opts = { ...devices['iPhone 13'], locale, timezoneId: 'Europe/Prague' };

    // ---------- before value ----------
    const P = await phone(b, opts, { blockAha: true });
    await demoToday(P.p);
    ok(await P.p.getByTestId('install-card').count() === 0, `${lang}: no Home Screen card on Today before any aha`);

    const A = await phone(b, opts);
    await A.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
    await A.p.goto(B + '/t');
    await A.p.locator('form.ft-form').waitFor();
    for (const i of EVENINGS) await A.p.locator('button.ft-cell').nth(i).click();
    await A.p.getByLabel(t('Your name')).fill('Ana');
    await A.p.getByRole('button', { name: t('Get my link') }).click();
    const linkBox = A.p.getByRole('textbox', { name: t('Link'), exact: true });
    await linkBox.waitFor();
    await A.p.getByRole('button', { name: t('Copy'), exact: true }).click();
    await A.p.waitForTimeout(500);
    ok(await A.p.locator('details.ft-install').count() === 0, `${lang}: a link nobody answered yet shows no install row, even after copying it`);
    ok(await A.p.evaluate(() => !JSON.parse(localStorage.getItem('wcw-install') || '{}').aha), `${lang}: making and sending a link is not the aha`);
    const link = await linkBox.inputValue();

    // ---------- the aha: an overlap on the result ----------
    await P.p.goto(link);
    await P.p.getByRole('button', { name: t('Pick exact days instead') }).click();
    await P.p.getByLabel(t('Your name')).fill('Petr');
    for (const i of EVENINGS) await P.p.locator('button.ft-cell').nth(i).click();
    await P.p.getByRole('button', { name: t('Show our overlap') }).click();
    await P.p.getByTestId('best-bet').waitFor();
    const row = P.p.locator('details.ft-install'), result = P.p.url();
    await P.p.waitForTimeout(500);
    ok(await row.count() === 0, `${lang}: nothing is on this phone yet, so the result offers no icon for it (WCW-252)`);

    await P.p.goto(B + '/app');
    const card = P.p.getByTestId('install-card');
    await card.waitFor({ timeout: 8000 });
    await P.p.waitForTimeout(2600); // the launch hello lifts
    ok(true, `${lang}: after the overlap, Today offers the Home Screen`);
    const cdBox = await P.p.getByTestId('countdown').boundingBox();
    const cardBox = await card.boundingBox();
    ok(cardBox.y > cdBox.y, `${lang}: the card sits under the time together, not above it`);
    ok((await card.innerText()).includes(t('Keep your time together one tap away')), `${lang}: card title in ${lang}`);
    await card.getByRole('button', { name: t('Show me how') }).click();
    const demo = card.locator('.idm');
    await demo.waitFor();
    await P.p.waitForFunction(() => document.querySelector('[data-testid="install-card"] .idm')?.getAttribute('data-frame') === '1', null, { timeout: 12000 });
    ok(await demo.count() === 1 && (await demo.locator('.idm-step').count()) === 3, `${lang}: iPhone Safari gets the played Safari steps`);
    await card.scrollIntoViewIfNeeded();
    await P.p.waitForTimeout(700);
    await card.screenshot({ path: path.join(SHOTS, `install-aha-card-${lang}-390.png`) });
    await P.p.screenshot({ path: path.join(SHOTS, `install-aha-today-${lang}-390.png`) });

    // ---------- offline read ----------
    note(`${lang}: going offline (Playwright context.setOffline(true)), iPhone 13, demo data on the device`);
    await P.p.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15000 }).catch(() => {});
    // The partner came in through a link page; opening the app made the worker cache it (WCW-225).
    ok(await appCached(P.p) === true, `${lang}: the app is cached for offline use`);
    await P.p.reload();
    await P.p.getByTestId('countdown').waitFor();
    await P.ctx.setOffline(true);
    let failed = 0;
    P.p.on('requestfailed', () => { failed += 1; });
    await P.p.goto(B + '/app');
    await P.p.getByTestId('countdown').waitFor({ timeout: 10000 });
    const cdText = (await P.p.getByTestId('countdown').innerText()).replace(/\s+/g, ' ');
    note(`${lang}: offline /app opened from the service worker cache; countdown reads "${cdText.slice(0, 80)}"`);
    ok(await P.p.locator('h1').first().isVisible(), `${lang}: offline, Today opens with its greeting`);
    ok(cdText.length > 10, `${lang}: offline, the next time together is readable`);
    const lists = await P.p.getByText('Take the bins out').count();
    note(`${lang}: offline, chores from the device are listed: ${lists > 0}`);
    await P.p.waitForTimeout(2600);
    await P.p.screenshot({ path: path.join(SHOTS, `install-aha-offline-${lang}-390.png`) });
    await P.ctx.setOffline(false);
    note(`${lang}: back online; requests that failed while offline (expected, e.g. counters): ${failed}`);

    // ---------- Not now ----------
    await P.p.reload();
    await card.waitFor();
    await P.p.getByTestId('install-card-hide').click();
    await card.waitFor({ state: 'detached', timeout: 3000 }); // it folds away (WCW-219)
    ok(await card.count() === 0, `${lang}: Not now hides it at once`);
    const st = await P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-install')));
    ok(st.notNow === 1 && typeof st.until === 'string', `${lang}: Not now waits 14 days (${st.until})`);
    await P.p.reload();
    await P.p.getByTestId('countdown').waitFor();
    ok(await card.count() === 0, `${lang}: still hidden after a reload`);

    // ---------- the row on the result: once that week is kept on the phone (WCW-252) ----------
    // A phone of its own: the demo already has every space Free gives, so there is nowhere to keep one more.
    const K = await phone(b, opts);
    await K.p.goto(result);
    await K.p.getByRole('button', { name: t('Already answered? See the result') }).click();
    await K.p.getByRole('button', { name: 'Petr', exact: true }).click();
    await K.p.getByRole('button', { name: brand('Keep it in {brand}') }).click();
    await K.p.waitForURL(/\/app\/find-time/);
    await K.p.goto(result);
    const kept = K.p.locator('details.ft-install');
    await kept.waitFor(); // and the result itself: who said they are Petr isn't asked for his times again
    ok(await kept.count() === 1 && !(await kept.evaluate((d) => d.open)), `${lang}: a kept overlap on screen, one closed "Put it on your phone" row`);
    ok((await kept.locator('summary').innerText()).includes(brand('Put {brand} on your phone')), `${lang}: row text in ${lang}`);
    await K.ctx.close();
    ok(P.errors.length === 0 && A.errors.length === 0, `${lang}: no page errors ${JSON.stringify([...P.errors, ...A.errors])}`);
    await P.ctx.close();
    await A.ctx.close();

    // ---------- 320 px and dark ----------
    const S = await phone(b, { viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: devices['iPhone SE'].userAgent, locale, timezoneId: 'Europe/Prague', colorScheme: 'dark' }, { aha: true });
    await demoToday(S.p);
    const c2 = S.p.getByTestId('install-card');
    await c2.waitFor();
    await S.p.waitForTimeout(2600);
    ok(await S.p.evaluate(() => document.documentElement.scrollWidth) <= 320, `${lang}: 320 px, nothing overflows`);
    await c2.scrollIntoViewIfNeeded();
    await S.p.waitForTimeout(500);
    await c2.screenshot({ path: path.join(SHOTS, `install-aha-card-${lang}-320-dark.png`) });
    await S.ctx.close();
  }

  // ---------- each browser its own steps ----------
  const C = await phone(b, { ...devices['iPhone 13'], userAgent: CHROME_IOS }, { aha: true });
  await demoToday(C.p);
  await C.p.getByTestId('install-card').getByRole('button', { name: 'Show me how' }).click();
  await C.p.waitForTimeout(2600);
  const steps = await C.p.getByTestId('install-card').locator('ol').innerText();
  ok(/In Chrome, tap Share/.test(steps) && !/Safari|Open as Web App/.test(steps), 'Chrome on iPhone: Chrome’s steps, no Safari steps');
  ok(await C.p.getByTestId('install-card').locator('.idm').count() === 0, 'Chrome on iPhone: no Safari demo');
  await C.p.getByTestId('install-card').screenshot({ path: path.join(SHOTS, 'install-aha-card-ios-chrome.png') });
  await C.ctx.close();

  const Ad = await phone(b, { ...devices['Pixel 7'] }, { aha: true });
  await demoToday(Ad.p);
  await Ad.p.getByTestId('install-card').getByRole('button', { name: 'Show me how' }).click();
  const as = await Ad.p.getByTestId('install-card').locator('ol').innerText();
  ok(/In Chrome, tap the ⋮ menu/.test(as) && !/Safari/.test(as), 'Android Chrome (no browser prompt in a headless run): Chrome’s menu steps');
  await Ad.ctx.close();

  // ---------- WCW-209: Chrome offers its prompt once, on the page it first loads; every Install button keeps it ----------
  const early = (outcome) => {
    // Fires while the page is still being read, before the app's scripts have run.
    const o = new MutationObserver(() => {
      if (!document.body) return;
      o.disconnect();
      if (sessionStorage.getItem('fired')) return;
      sessionStorage.setItem('fired', '1');
      const e = new Event('beforeinstallprompt', { cancelable: true });
      window.__prompts = 0;
      e.prompt = async () => { window.__prompts += 1; };
      e.userChoice = Promise.resolve({ outcome });
      window.dispatchEvent(e);
      window.__held = e.defaultPrevented;
    });
    o.observe(document, { childList: true, subtree: true });
  };
  for (const outcome of ['accepted', 'dismissed']) {
    const E = await phone(b, { ...devices['Pixel 7'], locale: 'en-GB' }, { aha: true });
    await E.ctx.addInitScript(early, outcome);
    await demoToday(E.p);
    ok(await E.p.evaluate(() => window.__held === true), `Android ${outcome}: the browser's prompt is held before the app has loaded`);
    await E.p.getByTestId('install-card').getByRole('button', { name: 'Install', exact: true }).waitFor();
    ok(true, `Android ${outcome}: Today's card has the one-tap Install button`);
    await E.p.locator('a[href="/app/you"]').first().click();
    await E.p.locator('a[href="/app/install"]').first().click();
    await E.p.waitForURL('**/app/install');
    const btn = E.p.getByRole('button', { name: 'Install WeCanWhen' });
    await btn.waitFor({ timeout: 8000 });
    ok(true, `Android ${outcome}: Settings → Install on your phone still has the one-tap button`);
    await E.p.waitForTimeout(1200);
    if (outcome === 'accepted') await E.p.screenshot({ path: path.join(SHOTS, 'install-page-android-390.png') });
    await btn.click();
    await E.p.getByText(outcome === 'accepted' ? 'Installed. Open WeCanWhen from your home screen.' : 'No problem, it works in the browser too.').waitFor();
    ok(await E.p.evaluate(() => window.__prompts) === 1 && await btn.count() === 0, `Android ${outcome}: one tap opens the browser's prompt once, then the page says what happened`);
    ok(E.errors.length === 0, `Android ${outcome}: no page errors ${JSON.stringify(E.errors)}`);
    await E.ctx.close();
  }

  const D = await phone(b, { viewport: { width: 1280, height: 900 } }, { aha: true });
  await demoToday(D.p);
  ok(await D.p.getByTestId('install-card').count() === 0, 'a computer whose browser has not offered to install: no card');
  await D.ctx.close();

  const I = await phone(b, { ...devices['iPhone 13'] }, { aha: true });
  await I.ctx.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
  const ip = await I.ctx.newPage();
  await ip.goto(B + '/app');
  await ip.getByRole('button', { name: /demo data/i }).click();
  await ip.getByTestId('countdown').waitFor();
  await ip.waitForTimeout(800);
  ok(await ip.getByTestId('install-card').count() === 0, 'in the installed app: no card');
  ok(await ip.evaluate(() => JSON.parse(localStorage.getItem('wcw-install')).installed === true), 'opening from the Home Screen marks this device installed');
  await I.ctx.close();

  // ---------- WCW-207: days to the next time together on the app icon ----------
  const G = await phone(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
  await G.ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    window.__badge = [];
    navigator.setAppBadge = (n) => { window.__badge.push(n); return Promise.resolve(); };
    navigator.clearAppBadge = () => { window.__badge.push(0); return Promise.resolve(); };
  });
  const gp = await G.ctx.newPage();
  gp.on('pageerror', (e) => G.errors.push(e.message));
  await gp.goto(B + '/app');
  await gp.getByRole('button', { name: /demo data/i }).click();
  await gp.getByTestId('countdown').waitFor();
  await gp.waitForTimeout(800);
  const cd = await gp.getByTestId('countdown').innerText();
  const want = /Tomorrow/.test(cd) ? 1 : null;
  const last = await gp.evaluate(() => window.__badge.at(-1));
  ok(want === null ? typeof last === 'number' : last === want, `installed app: the icon shows days to the next time together (${last}; Today says "${cd.split('\n')[1]}")`);
  await gp.goto(B + '/app/notifications');
  const sw = gp.getByRole('switch', { name: 'Days to go on the app icon' });
  await sw.waitFor();
  await gp.waitForTimeout(2600);
  await sw.scrollIntoViewIfNeeded();
  await gp.screenshot({ path: path.join(SHOTS, 'icon-badge-switch-en-390.png') });
  await sw.click();
  ok(await gp.evaluate(() => window.__badge.at(-1)) === 0 && await gp.evaluate(() => localStorage.getItem('wcw-badge')) === 'off', 'switched off: the icon is cleared and stays off');
  await sw.click();
  ok(await gp.evaluate(() => window.__badge.at(-1)) === last, 'switched on again: the number is back');
  ok(G.errors.length === 0, `badge: no page errors ${JSON.stringify(G.errors)}`);
  await G.ctx.close();

  const Bw = await phone(b, { ...devices['iPhone 13'] });
  await Bw.ctx.addInitScript(() => { window.__badge = []; navigator.setAppBadge = (n) => { window.__badge.push(n); return Promise.resolve(); }; });
  const bp = await Bw.ctx.newPage();
  await bp.goto(B + '/app');
  await bp.getByRole('button', { name: /demo data/i }).click();
  await bp.getByTestId('countdown').waitFor();
  await bp.waitForTimeout(800);
  ok(await bp.evaluate(() => window.__badge.length) === 0, 'in a browser tab: nothing is put on any icon');
  await bp.goto(B + '/app/notifications');
  await bp.waitForTimeout(1500);
  ok(await bp.getByRole('switch', { name: 'Days to go on the app icon' }).count() === 0, 'in a browser tab: no badge switch');
  await Bw.ctx.close();

  if (LOG) fs.writeFileSync(LOG, logLines.join('\n') + '\n');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
