/**
 * PWA update and rollback path, end to end (Chromium, iPhone 13 emulation).
 * Serves a private copy of out/, publishes a "new release" by changing sw.js
 * on the server, and checks that the installed app:
 *  - offers the update, applies it on tap, and reloads into the new version;
 *  - keeps every byte of on-device data (no reinstall, no data loss);
 *  - drops the previous release's caches and still works offline afterwards,
 *    including pages never opened before the update;
 *  - does the same when the server rolls back to the earlier sw.js;
 *  - WCW-225: on a device that first opened the app while an update waited, still opens the app
 *    offline after taking the update offline, and takes an update at once even while the running
 *    version is still saving the app (slow network).
 * That is a page that was left open. One that is opened after a release: e2e/update-fresh.cjs.
 * Usage: node e2e/update.cjs [outDir]
 */
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const src = path.resolve(process.argv[2] || 'out');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcw-update-'));
  fs.cpSync(src, dir, { recursive: true });
  const { startServer } = await import(path.join(__dirname, '../scripts/serve-static.mjs'));
  let slow = 0; // ms the server holds back app pages, to stand in for a slow network
  const { server, url: B } = await startServer(dir, 0, { delay: (path) => (slow && /^\/app(\/|$)/.test(path) ? slow : 0) });
  const swFile = path.join(dir, 'sw.js');
  const original = fs.readFileSync(swFile, 'utf8');
  // Every page here is this build's, and a page isn't offered the release it already is (WCW-231). So the
  // releases that come and go have names of their own, as they have for a page that was left open.
  const release = (version) => original.replace(/const VERSION = "[^"]+";/, `const VERSION = "${version}";`);
  const v1 = '0.0.1-1111111111111111', v2 = '0.0.2-2222222222222222';
  fs.writeFileSync(swFile, release(v1));

  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  const swVersion = (pg = p) => pg.evaluate(() => new Promise((res) => {
    const c = navigator.serviceWorker.controller; if (!c) return res(null);
    const ch = new MessageChannel(); ch.port1.onmessage = (e) => res(e.data); c.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  }));
  const waitForController = () => p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  const data = () => p.evaluate(() => localStorage.getItem('wcw-data-v1'));
  const cacheNames = () => p.evaluate(() => caches.keys());

  // Install release 1 and create data.
  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.waitForSelector('h1:has-text("Alex")');
  await waitForController();
  await p.reload();
  await waitForController();
  ok((await swVersion()) === v1, `release 1 active (${v1})`);
  const before = await data();
  ok(before && before.length > 100, 'on-device data created');

  async function publishAndUpdate(body, expected, label) {
    fs.writeFileSync(swFile, body);
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await p.locator('text=A new version of WeCanWhen is ready').waitFor({ timeout: 15000 });
    ok(true, `${label}: update offered in the app`);
    await Promise.all([p.waitForEvent('load', { timeout: 15000 }), p.click('button:has-text("Update")')]);
    await waitForController();
    ok((await swVersion()) === expected, `${label}: new worker active (${expected})`);
    ok((await data()) === before, `${label}: on-device data unchanged`);
    await p.waitForSelector('h1:has-text("Alex")');
    const names = await cacheNames();
    ok(names.every((n) => !n.startsWith('wcw-') || n.endsWith(expected)), `${label}: previous caches removed (${names.join(', ')})`);
    await ctx.setOffline(true);
    await p.goto(B + '/app/find-time');
    await p.waitForSelector('.avail', { timeout: 10000 });
    ok(true, `${label}: offline, a page not opened since the update still works`);
    await p.goto(B + '/app');
    await p.waitForSelector('h1:has-text("Alex")');
    await ctx.setOffline(false);
  }

  await publishAndUpdate(release(v2), v2, 'release 2');
  await publishAndUpdate(release(v1), v1, 'rollback to release 1');

  // You → About this version shows the release.
  await p.goto(B + '/app/you');
  ok(await p.locator('[data-testid=app-version]').waitFor({ timeout: 10000 }).then(() => true, () => false), 'version shown in You → About this version');

  // WCW-225. A device that has only seen a public page holds just the offline page; the app is then
  // first opened while an update waits.
  const NOT_OFFLINE = 'isn’t available offline';
  async function publicDevice() {
    const c = await quiet(b, { ...devices['iPhone 13'] });
    const q = await c.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(B + '/privacy');
    await q.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    return { c, q };
  }
  async function offerUpdate(q, version) {
    fs.writeFileSync(swFile, release(version));
    await q.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await q.locator('text=A new version of WeCanWhen is ready').waitFor({ timeout: 15000 });
  }
  async function opensOffline(c, q, label) {
    await c.setOffline(true);
    for (const u of ['/app/calendar', '/app']) {
      await q.goto(B + u).catch(() => {});
      const h1 = await q.locator('h1').first().waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
      ok(h1 && !(await q.getByText(NOT_OFFLINE).count()), `${label}: offline, ${u} opens from the cache`);
    }
    await c.setOffline(false);
  }

  // Only the running version hears that the app was opened (the update installed a moment before,
  // or its own download was cut short); the update is then taken offline.
  {
    const { c, q } = await publicDevice();
    const v3 = `${v1}-carry`;
    await offerUpdate(q, v3);
    const told = await q.evaluate(() => new Promise((res) => {
      const ch = new MessageChannel(); ch.port1.onmessage = (e) => res(e.data);
      navigator.serviceWorker.controller.postMessage({ type: 'APP_OPENED' }, [ch.port2]);
    }));
    ok(told === true, 'app opened while an update waits: the running version caches it');
    ok(!(await q.evaluate((v) => caches.open(`wcw-shell-${v}`).then((s) => s.match('/app')).then(Boolean), v3)), 'the waiting update does not hold the app');
    await c.setOffline(true);
    await Promise.all([q.waitForEvent('load', { timeout: 15000 }), q.click('button:has-text("Update")')]);
    await q.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    ok((await swVersion(q)) === v3, `update taken offline: new worker active (${v3})`);
    const names = await q.evaluate(() => caches.keys());
    ok(names.every((n) => !n.startsWith('wcw-') || n.endsWith(v3)), `update taken offline: previous caches removed (${names.join(', ')})`);
    await c.setOffline(false);
    await opensOffline(c, q, 'update taken offline: the app was carried over, and');
    await c.close();
  }

  // Every version hears it, and the running one starts saving the app over a slow network: the
  // update still takes over at once, and the new version ends up holding the app. (The reload after
  // it can still queue behind the downloads here: this server speaks HTTP/1.1, six connections.)
  {
    const { c, q } = await publicDevice();
    const v4 = `${v1}-busy`;
    await offerUpdate(q, v4);
    slow = 5000;
    await q.evaluate(() => navigator.serviceWorker.getRegistration().then((reg) => {
      for (const w of new Set([reg.installing, reg.waiting, reg.active])) w?.postMessage({ type: 'APP_OPENED' });
    }));
    await q.waitForTimeout(500);
    const t0 = await q.evaluate(() => {
      navigator.serviceWorker.addEventListener('controllerchange', () => sessionStorage.setItem('wcw-test-takeover', String(Date.now())));
      return Date.now();
    });
    await Promise.all([q.waitForEvent('load', { timeout: 60000 }), q.click('button:has-text("Update")')]);
    slow = 0;
    const took = Number(await q.evaluate(() => sessionStorage.getItem('wcw-test-takeover'))) - t0;
    ok(took >= 0 && took < 2500, `update while the running version saves the app: it takes over at once (${took} ms after the tap; each app page takes 5 s)`);
    await q.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    ok((await swVersion(q)) === v4, `busy update: new worker active (${v4})`);
    const ready = await q.evaluate((v) => new Promise((res) => {
      const end = Date.now() + 30000;
      const check = async () => {
        if (await (await caches.open(`wcw-shell-${v}`)).match('/__wcw-app-ready')) return res(true);
        if (Date.now() > end) return res(false);
        setTimeout(check, 250);
      };
      check();
    }), v4);
    ok(ready, 'busy update: the new version finishes saving the app');
    const left = await q.evaluate(() => caches.keys());
    ok(left.every((n) => !n.startsWith('wcw-') || n.endsWith(v4)), `busy update: only the new version's caches are left (${left.join(', ')})`);
    await opensOffline(c, q, 'busy update');
    await c.close();
  }
  fs.writeFileSync(swFile, original);

  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e.message); process.exit(1); });
