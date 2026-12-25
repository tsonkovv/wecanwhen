/**
 * Post-deployment browser check (Chromium, iPhone 13 emulation): loads the
 * live site like a phone, fails on JavaScript errors, and checks the service
 * worker installs with the deployed version and the app shell opens offline.
 * Creates no data on the server (WeCanWhen has none; this is a fresh browser).
 *   node scripts/smoke-browser.cjs https://wecanwhen.app [expectedVersion]
 */
const { chromium, devices } = require('playwright');

const base = (process.argv[2] || 'https://wecanwhen.app').replace(/\/$/, '');
const expected = process.argv[3];
let failed = 0;
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // Resource failures are judged by type below; the matching console line is not counted twice.
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  // Requests the service worker makes: opening the app makes it cache every page and script
  // (releases before WCW-225 did that while installing, on any page).
  const swPending = new Set();
  const swFailed = [];
  let swDone = 0;
  const swPath = (r) => new URL(r.url()).pathname;
  ctx.on('request', (r) => { if (r.serviceWorker()) swPending.add(swPath(r)); });
  ctx.on('requestfinished', async (r) => {
    if (!r.serviceWorker()) return;
    swPending.delete(swPath(r));
    swDone++;
    const status = (await r.response().catch(() => null))?.status() ?? 0;
    if (status >= 400) swFailed.push(`${swPath(r)} (${status})`);
  });
  ctx.on('requestfailed', (r) => { if (r.serviceWorker()) { swPending.delete(swPath(r)); swFailed.push(`${swPath(r)} (${r.failure()?.errorText})`); } });
  const broken = [];
  const missingImages = [];
  p.on('response', (r) => {
    if (r.status() < 400) return;
    const type = r.request().resourceType();
    (type === 'image' ? missingImages : broken).push(`${r.status()} ${type} ${new URL(r.url()).pathname}`);
  });

  await p.goto(base + '/', { waitUntil: 'networkidle' });
  ok(await p.locator('h1').first().isVisible(), 'landing renders');
  await p.goto(base + '/app', { waitUntil: 'networkidle' });
  // Accounts on (production): sign-up first. Accounts off (local builds): the demo choice.
  await p.locator('text=/Create your free account|Try it with demo data/').first().waitFor({ timeout: 10000 }).catch(() => {});
  ok(await p.locator('text=/Create your free account|Try it with demo data/').first().isVisible(), 'app opens to onboarding');

  await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  // Ask the active worker itself: on a slow runner it can be activated before it has
  // claimed this page (controller still null), which is not a failure of the release.
  const sw = await p.evaluate(() => new Promise(async (res) => {
    setTimeout(() => res(null), 10000);
    const reg = await navigator.serviceWorker.ready;
    const c = navigator.serviceWorker.controller || reg.active; if (!c) return res(null);
    const ch = new MessageChannel(); ch.port1.onmessage = (e) => res(e.data); c.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  }));
  ok(!!sw, `service worker active (${sw})`);
  if (!sw) {
    // Say why, so a CI failure can be traced without reproducing it.
    const state = await p.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      if (!r) return 'no registration';
      const s = (w) => (w ? w.state : '-');
      return `installing=${s(r.installing)} waiting=${s(r.waiting)} active=${s(r.active)} controller=${!!navigator.serviceWorker.controller}`;
    }).catch((e) => 'could not read: ' + e.message);
    console.log(`  service worker registration: ${state}`);
    console.log(`  service worker requests: ${swDone} finished, ${swFailed.length} failed, ${swPending.size} still open`);
    for (const f of swFailed.slice(0, 10)) console.log(`    failed: ${f}`);
    for (const u of [...swPending].slice(0, 10)) console.log(`    open: ${u}`);
  }
  if (expected) ok(typeof sw === 'string' && sw.startsWith(expected + '-'), `service worker is release ${expected}`);

  // Opening the app (above) makes the worker cache all of it, and it answers once it has (WCW-225).
  // A version from before that (a rollback) caches everything while installing and gives no answer.
  const swText = await p.evaluate(() => fetch('/sw.js', { cache: 'no-store' }).then((r) => r.text(), () => ''));
  if (swText.includes('APP_OPENED')) {
    const appOpened = () => p.evaluate(() => new Promise((res) => {
      setTimeout(() => res(null), 60000);
      navigator.serviceWorker.ready.then((reg) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => res(e.data);
        reg.active.postMessage({ type: 'APP_OPENED' }, [ch.port2]);
      });
    }));
    let cached = await appOpened();
    if (cached !== true) {
      // A download that failed once (a dropped connection) is fetched again, alone, on the next ask.
      console.log(`  the app was not cached on the first ask (${cached}); worker downloads: ${swDone} finished, ${swFailed.length} failed, ${swPending.size} still open`);
      for (const f of swFailed.slice(0, 10)) console.log(`    failed: ${f}`);
      cached = await appOpened();
      if (cached === true) console.log('  cached on the second ask');
    }
    ok(cached === true, `the app is cached for offline use (${cached})`);
  }

  await ctx.setOffline(true);
  await p.goto(base + '/app/calendar').catch(() => {});
  // Wait for the heading instead of reading it at once: the cached page still has to start
  // its scripts, and on a slow runner an instant read failed although the page was fine (WCW-095).
  // The offline page ("You're offline") has a heading too: it means the app was not cached.
  const h1 = p.locator('h1').first();
  const heading = await h1.waitFor({ state: 'visible', timeout: 10000 }).then(() => h1.innerText(), () => null);
  ok(heading !== null && !/offline/i.test(heading), `app shell opens offline${heading ? ` ("${heading}")` : ''}`);
  await ctx.setOffline(false);

  ok(broken.length === 0, `no broken scripts, styles or pages${broken.length ? ': ' + broken.join(', ') : ''}`);
  if (missingImages.length) console.log(`  note: ${missingImages.length} optional images missing (${missingImages.join(', ')})`);
  ok(errors.length === 0, `no JavaScript errors${errors.length ? ': ' + JSON.stringify(errors.slice(0, 5)) : ''}`);
  await b.close();
  console.log(failed ? `\n✗ ${failed} browser checks failed` : '\n✓ browser checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('✗ browser check could not run: ' + e.message); process.exit(2); });
