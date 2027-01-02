/**
 * WCW-231: the first page after a release usually comes fresh from the network, so it already is the
 * new version. Then nothing asks for an update, on top of What's new saying that the app just did:
 *  - the new version takes over by itself: no card, nothing loaded again, the same data, and offline is
 *    the new version too;
 *  - with a second window open it doesn't, because that one may still run the older version: the card is
 *    offered as before, and a window that is new already only loses its card on a tap;
 *  - What's new is the only thing on the screen that asks for anything.
 * A page that still is the older version is offered the update as always: e2e/update.cjs.
 * Usage: node e2e/update-fresh.cjs [outDir]
 */
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const CARD = 'A new version of WeCanWhen is ready';

(async () => {
  const src = path.resolve(process.argv[2] || 'out');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcw-fresh-'));
  fs.cpSync(src, dir, { recursive: true });
  const { startServer } = await import(path.join(__dirname, '../scripts/serve-static.mjs'));
  const { server, url: B } = await startServer(dir);
  const swFile = path.join(dir, 'sw.js');
  const template = fs.readFileSync(swFile, 'utf8');
  /** Puts a worker of this version on the server, named the way scripts/stamp-release.mjs names it. */
  const publish = (version) => fs.writeFileSync(swFile, template.replace(/const VERSION = "[^"]+";/, `const VERSION = "${version}";`));

  const b = await chromium.launch();
  const errors = [];
  /** A phone whose pages note every load, and whether the card was ever on the screen. */
  const device = async (c) => {
    c.on('page', (p) => { p.loads = 0; p.on('load', () => p.loads++); p.on('pageerror', (e) => errors.push(e.message)); });
    await c.addInitScript((text) => {
      new MutationObserver(() => { if ([...document.querySelectorAll('[role=status]')].some((e) => e.textContent.includes(text))) window.__card = true; }).observe(document, { childList: true, subtree: true });
    }, CARD);
    return c;
  };
  const running = (p) => p.evaluate(() => new Promise((res) => {
    const c = navigator.serviceWorker.controller; if (!c) return res(null);
    const ch = new MessageChannel(); ch.port1.onmessage = (e) => res(e.data); c.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  }));
  /**
   * Waits until this version runs and has tidied up, then asks it once. It looks at the copies on the
   * device, not at the worker: a browser lets the next version take over only once the running one has
   * been idle for a moment, and a question every tenth of a second keeps it busy for good.
   */
  const runs = async (p, version) => {
    for (const end = Date.now() + 25000; Date.now() < end; await p.waitForTimeout(100)) {
      const only = await p.evaluate((v) => caches.keys().then((ks) => { const mine = ks.filter((k) => k.startsWith('wcw-')); return !!navigator.serviceWorker.controller && mine.length > 0 && mine.every((k) => k.endsWith(v)); }), version).catch(() => false);
      if (only) return (await running(p)) === version;
    }
    return false;
  };
  const data = (p) => p.evaluate(() => localStorage.getItem('wcw-data-v1'));
  const card = (p) => p.getByText(CARD);
  const cardSeen = (p) => p.evaluate(() => window.__card === true);
  const demo = async (p) => { await p.goto(B + '/app'); await p.click('text=Try it with demo data'); };
  const today = (p) => p.waitForSelector('h1:has-text("Alex")');

  const older = (n) => `0.0.1-000000000000000${n}`;
  let mine; // a version of the release this build is

  // The app is opened again after a release.
  {
    publish(older(1));
    const c = await device(await quiet(b, { ...devices['iPhone 13'] })), p = await c.newPage();
    await demo(p); await today(p);
    ok(await runs(p, older(1)), 'a device with an older version');
    await p.goto(B + '/app/you');
    const says = await p.locator('[data-testid=app-version]').innerText();
    mine = (n) => `${says.match(/(\d+\.\d+\.\d+\S*|dev)\s*$/)[1]}-111111111111111${n}`;
    const before = await data(p);

    publish(mine(1));
    await p.goto(B + '/app'); await today(p);
    const loads = p.loads;
    ok(await runs(p, mine(1)), `opened after the release: the new version takes over by itself, and only it is kept (${mine(1)})`);
    await p.waitForTimeout(600);
    ok(!(await cardSeen(p)), 'nothing asks for an update: the page is the new version already');
    ok(p.loads === loads, 'and it is not loaded again');
    ok((await data(p)) === before, 'the data on the device is the same');
    await c.setOffline(true);
    await p.goto(B + '/app/find-time');
    await p.waitForSelector('.avail', { timeout: 10000 });
    ok(true, 'offline, a page not opened since the release works');
    await c.setOffline(false);
    await c.close();
  }

  // Two windows. The second one could be in the middle of something on the older version, so nothing is
  // taken over behind its back.
  {
    publish(older(2));
    const c = await device(await quiet(b, { ...devices['iPhone 13'] })), p = await c.newPage();
    await demo(p); await today(p);
    ok(await runs(p, older(2)), 'another device with an older version');
    const q = await c.newPage();
    await q.goto(B + '/app/calendar');
    await q.locator('h1').first().waitFor();
    publish(mine(2));
    await p.goto(B + '/app'); await today(p);
    await card(p).waitFor({ timeout: 25000 });
    const loads = [p.loads, q.loads];
    ok((await running(p)) === older(2), 'two windows: the new version waits, and the update is offered');
    ok(q.loads === 1, 'the other window is left alone');
    await p.getByRole('button', { name: 'Update', exact: true }).click();
    ok(await runs(p, mine(2)), 'a tap on Update: the new version takes over');
    await card(p).waitFor({ state: 'detached', timeout: 5000 });
    await card(q).waitFor({ state: 'detached', timeout: 5000 });
    ok(p.loads === loads[0] && q.loads === loads[1], 'the card goes, and a window that is new already is not loaded again');
    await c.close();
  }

  // The same for someone who hasn't seen What's new yet.
  {
    publish(older(3));
    const c = await device(await b.newContext({ ...devices['iPhone 13'] })), p = await c.newPage();
    await c.addInitScript(() => { try { localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '0.0.1' })); localStorage.setItem('wcw-install', JSON.stringify({ notNow: 2 })); } catch {} });
    await demo(p);
    ok(await runs(p, older(3)), 'a third device, whose owner hasn’t seen What’s new');
    publish(mine(3));
    await p.goto(B + '/app');
    const news = p.getByRole('dialog').filter({ hasText: 'What’s new' });
    await news.waitFor({ timeout: 15000 });
    const loads = p.loads;
    ok(await runs(p, mine(3)), 'What’s new opens, and the new version takes over behind it');
    await p.waitForTimeout(600);
    ok(!(await cardSeen(p)) && p.loads === loads && (await news.isVisible()), 'What’s new is the only thing that asks for anything, and stays where it is');
    await c.close();
  }

  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e.message); process.exit(1); });
