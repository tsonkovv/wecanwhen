// Notifications (WCW-059): never asked on first load or without an account,
// the Notifications page explains what you get, and Settings links to it.
// The push itself is covered by supabase/tests (queue) and scripts/sw-push.test.mjs (worker).
//   BASE_URL=http://localhost:3000 node e2e/notify.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  let asked = 0;
  await p.exposeFunction('__asked', () => { asked++; });
  await p.addInitScript(() => {
    if ('Notification' in window) {
      const real = Notification.requestPermission.bind(Notification);
      Notification.requestPermission = (...a) => { window.__asked(); return real(...a); };
    }
  });

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.waitForTimeout(1500);
  ok(asked === 0 && !(await p.getByRole('dialog', { name: 'Notifications' }).count()), 'no notification ask on first load');

  // A plan without an account: alerts come from synced plans, so no ask.
  await p.goto(B + '/app/add');
  await p.getByRole('textbox', { name: 'What' }).first().fill('Picnic');
  await p.getByRole('button', { name: 'Add plan' }).click();
  await p.waitForTimeout(1800);
  ok(asked === 0 && !(await p.getByRole('dialog', { name: 'Notifications' }).count()), 'no ask without an account, even after a plan');

  await p.goto(B + '/app/settings');
  const row = p.getByRole('link', { name: /Notifications/ });
  await row.waitFor();
  ok(true, 'Settings links to Notifications');
  await row.click();
  await p.getByRole('heading', { name: 'Notifications' }).waitFor();
  ok(await p.getByText('Sign in to get alerts. They come from your synced plans.').isVisible(), 'signed out: says alerts need an account');
  ok(await p.getByText(/never more than five a day/).isVisible(), 'promises few alerts');
  await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/app-notifications-signed-out.png` });

  // First launch from the Home Screen in a build without sign-in: nothing to send, so no ask.
  const sctx = await quiet(b, { ...devices['Pixel 7'] });
  await sctx.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q); });
  const sp = await sctx.newPage();
  sp.on('pageerror', (e) => errors.push(e.message));
  await sp.goto(B + '/app');
  await sp.click('text=Try it with demo data');
  await sp.waitForTimeout(3500);
  ok(!(await sp.getByRole('dialog', { name: 'Notifications' }).count()), 'Home Screen launch without sign-in available: no ask');
  await sctx.close();

  ok(asked === 0, 'the browser was never asked without a tap');
  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
