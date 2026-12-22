// WCW-208: Today's next time together reaches the Android app's home screen widget.
// Chrome hands the page a message port; here the test plays Chrome's part. A real phone with the
// Play app is still needed to check Chrome's side (asset links, the port itself).
//   BASE_URL=http://localhost:3000 node e2e/widget-feed.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'cs-CZ', timezoneId: 'Europe/Prague' });
  // The port comes while the page is still loading, before React: it must not be lost.
  await ctx.addInitScript(() => {
    window.__got = [];
    document.addEventListener('DOMContentLoaded', () => {
      const c = new MessageChannel();
      c.port1.onmessage = (e) => window.__got.push(e.data);
      window.postMessage('', location.origin, [c.port2]);
    });
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const last = async () => JSON.parse(await p.evaluate(() => window.__got[window.__got.length - 1] ?? 'null'));

  await p.goto(B + '/app?source=pwa');
  await p.getByRole('button', { name: /demo data|ukázkov/i }).click();
  await p.getByTestId('countdown').waitFor({ timeout: 10000 });
  await p.waitForFunction(() => window.__got.some((t) => JSON.parse(t).items.length > 0), null, { timeout: 10000 });
  const f = await last();
  ok(f.v === 1 && f.lang === 'cs', 'the widget gets the next times, in the app language');
  ok(f.items.every((i, n) => i.end > i.start && (n === 0 || i.start >= f.items[n - 1].end)), 'times in order, none overlapping');
  ok(f.items.every((i) => Object.keys(i).sort().join() === 'allDay,end,kind,part,start'), 'only times: no titles, names or spaces');

  const n = await p.evaluate(() => window.__got.length);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__got.length)) <= n + 1, 'coming back does not flood the app');

  await p.reload();
  await p.getByTestId('countdown').waitFor({ timeout: 10000 });
  await p.waitForFunction(() => window.__got.some((t) => JSON.parse(t).items.length > 0), null, { timeout: 10000 });
  ok(true, 'a reload connects again');
  ok(errors.length === 0, 'no page errors ' + errors.join('; '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
