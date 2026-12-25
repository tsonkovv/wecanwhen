/**
 * PWA update and rollback path, end to end (Chromium, iPhone 13 emulation).
 * Serves a private copy of out/, publishes a "new release" by changing sw.js
 * on the server, and checks that the installed app:
 *  - offers the update, applies it on tap, and reloads into the new version;
 *  - keeps every byte of on-device data (no reinstall, no data loss);
 *  - drops the previous release's caches and still works offline afterwards,
 *    including pages never opened before the update;
 *  - does the same when the server rolls back to the earlier sw.js.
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
  const { server, url: B } = await startServer(dir);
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

  const swVersion = () => p.evaluate(() => new Promise((res) => {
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
  ok(await p.locator('[data-testid=app-version]').isVisible(), 'version shown in You → About this version');

  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e.message); process.exit(1); });
