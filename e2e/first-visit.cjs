// WCW-225: what the service worker downloads on a first visit, and offline once the app was opened.
//  1. A first visit to a public page (home, the Czech home, the Together link page) makes the worker
//     cache only the offline page and the files that page names. The visit has just loaded nearly
//     all of them, so they come from the browser's cache: the server sees only the offline page and
//     its own small script. No app page, no app file loaded on demand, no analytics.
//  2. The app opened straight away, or with the home page's link (no page load): the worker then
//     caches all of the app, and it opens offline, pages not visited included.
//  3. The analytics files listed in sw.js are never requested, by a page or the worker (nobody says
//     Yes here; after a Yes: e2e/posthog.cjs on the PostHog build).
// Offline, a page the worker does not hold shows the offline page, which offers the planner only
// when this device has it (after 1, it does not; after 2, its button opens the cached app).
// No request routing: it would turn off the browser's HTTP cache, which (1) relies on. The suite
// serves out/ itself to see what reaches the server.
//   Run: node e2e/first-visit.cjs   (after npm run build:release)
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { quiet } = require('./quiet-guide.cjs');
const { appCached } = require('./offline-ready.cjs');

const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const OUT = 'out';
const sw = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8');
const NEVER = JSON.parse(/const NEVER = new Set\((\[[^\]]*\])\);/.exec(sw)?.[1] ?? '[]');
// What the worker may cache on a public visit: the offline page and the files it names, as sw.js reads them.
const offlineHtml = fs.readFileSync(path.join(OUT, 'offline.html'), 'utf8');
const legacy = new Set((offlineHtml.match(/<script\b[^>]*>/gi) || []).filter((t) => /\bnomodule\b/i.test(t)).map((t) => /\bsrc="([^"]+)"/.exec(t)?.[1]));
const OFFLINE_SET = new Set(['/offline', ...[...offlineHtml.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)].map((m) => m[0]).filter((u) => !legacy.has(u))]);
const size = (u) => { try { return fs.statSync(path.join(OUT, u === '/offline' ? 'offline.html' : u)).size; } catch { return 0; } };
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const isApp = (u) => u === '/app' || u.startsWith('/app/');
const NOT_OFFLINE = 'isn’t available offline';
const PLANNER = 'Open my planner';

(async () => {
  const { startServer } = await import(pathToFileURL(path.resolve('scripts/serve-static.mjs')).href);
  const { server, url: B } = await startServer(OUT);
  const hits = [];
  server.on('request', (req) => hits.push({ path: new URL(req.url, B).pathname, from: req.headers.referer || '', dest: req.headers['sec-fetch-dest'] || '' }));
  const own = (h) => h.from.endsWith('/sw.js') && h.dest !== 'serviceworker'; // the worker's own fetch(), not one it passes on for the page
  const everything = [];
  const b = await chromium.launch();

  async function visit(entry, locale = 'en-US') {
    const ctx = await quiet(b, { ...devices['Pixel 7'], locale });
    // relayed: the page's own requests that went through the worker once it took over (it fetches
    // those for the page too); what is left of the worker's requests is what it asked for itself.
    const seen = { worker: [], relayed: new Set() };
    const ours = (r) => (new URL(r.url()).origin === new URL(B).origin ? new URL(r.url()).pathname : null);
    ctx.on('request', (r) => {
      const u = ours(r);
      if (!u) return;
      if (r.serviceWorker() && u !== '/sw.js') seen.worker.push(u);
      everything.push(u);
    });
    ctx.on('response', (res) => { const u = ours(res); if (u && res.fromServiceWorker() && !res.request().serviceWorker()) seen.relayed.add(u); });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const from = hits.length;
    await p.goto(B + entry, { waitUntil: 'load' });
    return { ctx, p, seen, errors, served: () => hits.slice(from) };
  }
  // The worker has installed and taken over (waitForFunction would not wait for an async check).
  const activated = async (p) => ok(await p.evaluate(() => new Promise((res) => {
    const end = Date.now() + 20000;
    const check = async () => {
      if ((await navigator.serviceWorker.getRegistration())?.active?.state === 'activated') return res(true);
      if (Date.now() > end) return res(false);
      setTimeout(check, 100);
    };
    check();
  })), 'the worker is installed and active');
  const cacheOf = async (p, kind) => p.evaluate(async (kind) => {
    for (const k of await caches.keys()) if (k.startsWith(`wcw-${kind}-`)) return (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname);
    return [];
  }, kind);
  // Offline, a page the worker does not hold (the privacy page): the offline page.
  async function offlinePage(V) {
    await V.p.goto(B + '/privacy').catch(() => {});
    return V.p.getByText(NOT_OFFLINE).first().waitFor({ timeout: 10000 }).then(() => true, () => false);
  }
  async function opensOffline(V, label) {
    await V.ctx.setOffline(true);
    for (const u of ['/app/calendar', '/app/budget', '/app']) {
      await V.p.goto(B + u).catch(() => {});
      const h1 = await V.p.locator('h1').first().waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
      ok(h1 && !(await V.p.getByText(NOT_OFFLINE).count()), `${label}, offline: ${u} opens from the cache`);
    }
    ok(await offlinePage(V), `${label}, offline: a page it does not hold shows the offline page`);
    const button = V.p.getByRole('link', { name: PLANNER });
    await button.waitFor({ timeout: 5000 }).catch(() => {});
    ok(await button.isVisible(), `${label}, offline: the offline page offers the planner`);
    await button.click();
    await V.p.waitForURL((u) => u.pathname === '/app', { timeout: 10000 }).catch(() => {});
    const h1 = await V.p.locator('h1').first().waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
    ok(h1 && !(await V.p.getByText(NOT_OFFLINE).count()), `${label}, offline: its button opens the app from the cache`);
    await V.ctx.setOffline(false);
  }

  try {
    ok(NEVER.length >= 2, `sw.js lists the analytics files it never caches (${NEVER.length})`);

    // 1. First visits to public pages
    for (const [entry, locale] of [['/', 'en-US'], ['/cs', 'cs-CZ'], ['/t', 'en-US']]) {
      const V = await visit(entry, locale);
      await activated(V.p);
      await V.p.waitForTimeout(1500); // anything late
      const asked = [...new Set(V.seen.worker.filter((u) => !V.seen.relayed.has(u)))];
      ok(asked.includes('/offline') && asked.every((u) => OFFLINE_SET.has(u)), `${entry}: the worker asks only for the offline page and files it names (${asked.length})`);
      ok(!asked.some((u) => isApp(u) || u === '/' || u === '/t'), `${entry}: no app page, home page or link page`);
      const loaded = new Set(V.served().filter((h) => !own(h)).map((h) => h.path));
      const fetched = V.served().filter(own).map((h) => h.path);
      ok(fetched.every((u) => u === '/offline' || (OFFLINE_SET.has(u) && !loaded.has(u))), `${entry}: what the visit loaded comes from the browser's cache, not the server again`);
      const bytes = fetched.reduce((n, u) => n + size(u), 0);
      ok(fetched.length <= 3 && bytes < 64 * 1024, `${entry}: the worker downloads ${fetched.length} files, ${kb(bytes)} (${fetched.join(', ')})`);
      const shell = await cacheOf(V.p, 'shell');
      ok(shell.length === 1 && shell[0] === '/offline', `${entry}: the page cache holds only the offline page`);
      ok(!(await cacheOf(V.p, 'static')).some((u) => NEVER.includes(u)), `${entry}: no analytics file in the cache`);
      ok(!V.errors.length, `${entry}: no page errors ${V.errors.join(' | ')}`);
      if (locale === 'en-US') {
        // The planner was never opened here: the offline page doesn't offer it (its button would
        // lead back to the offline page).
        await V.ctx.setOffline(true);
        ok(await offlinePage(V), `${entry}, offline: a page it does not hold shows the offline page`);
        const gone = await V.p.getByRole('link', { name: PLANNER }).waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false);
        ok(gone && !(await V.p.getByText('Your planner is').count()), `${entry}, offline: the offline page offers no planner this device doesn't have`);
        await V.ctx.setOffline(false);
      }
      await V.ctx.close();
    }

    // 2a. The app opened straight away (a full page load of /app)
    {
      const V = await visit('/app');
      ok(await appCached(V.p) === true, '/app first: the worker caches all of the app');
      const shell = await cacheOf(V.p, 'shell');
      ok(['/app', '/app/calendar', '/app/budget', '/offline'].every((u) => shell.includes(u)), `/app first: every app page is cached (${shell.length} entries)`);
      await opensOffline(V, '/app first');
      ok(!V.errors.length, `/app first: no page errors ${V.errors.join(' | ')}`);
      await V.ctx.close();
    }

    // 2b. The app opened with the home page's link: the window keeps the home page's address
    {
      const V = await visit('/');
      await activated(V.p);
      ok((await cacheOf(V.p, 'shell')).length === 1, 'home link: before the tap, only the offline page is cached');
      await V.p.locator('a.lp-top-cta').click();
      await V.p.waitForURL((u) => u.pathname === '/app');
      await V.p.locator('text=/Create your free account|Try it with demo data/').first().waitFor({ timeout: 15000 });
      ok(!V.served().some((h) => h.dest === 'document' && isApp(h.path)), 'home link: the app opened without a page load');
      ok(await appCached(V.p) === true, 'home link: the worker caches all of the app');
      await opensOffline(V, 'home link');
      ok(!V.errors.length, `home link: no page errors ${V.errors.join(' | ')}`);
      await V.ctx.close();
    }

    // 3. Analytics, all visits above
    const asked = everything.filter((u) => NEVER.includes(u));
    ok(!asked.length && !hits.some((h) => NEVER.includes(h.path)), `no analytics file requested by a page or the worker ${asked.join(', ')}`);
  } finally {
    await b.close();
    server.close();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
