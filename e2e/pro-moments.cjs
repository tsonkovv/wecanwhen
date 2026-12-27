// Pro at the right moments (WCW-140, WCW-D93). Run against the accounts build
// (see scripts/e2e-cloud.mjs) made with NEXT_PUBLIC_PRO_EXPERIMENT=true.
// Supabase is intercepted: no real project, account or payment is used.
// Checks: the welcome sheet offers the free trial with an honest timeline,
// starting it works, nothing else shows that day, then the day-5 and ended
// sheets point to Pro; Not now twice pauses the app-open reminder.
const { chromium, devices } = require('playwright');
const path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const DAY = 24 * 3600 * 1000;

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email })}.sig`;
  const HOME = '10000000-0000-4000-8000-000000000001';
  // The server's answer, changed by the test as days "pass".
  let state = { space_id: HOME, enabled: true, variant: 'trial', trial_days: 7, paid_pro: false, can_start_trial: true, trial: null };
  const counted = [];
  let started = 0;

  const U = user.id;
  const rows = {
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [{ id: HOME, name: 'Home', kind: 'household', owner_id: U, created_at: '2026-12-14T10:00:00Z' }],
    space_members: [{ id: '00000000-0000-4000-8000-0000000000d1', space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner' }],
    // A to-do keeps its closed menu in the page: with one on Today no offer or reminder ever opened (WCW-252).
    tasks: [{ id: '40000000-0000-4000-8000-000000000001', space_id: HOME, title: 'Water the plants', due_on: null, assignee_id: null, done: false, created_at: '2026-12-14T10:00:00Z' }],
  };
  const cors = { 'access-control-allow-origin': '*' };
  await ctx.route(`${SB}/**`, (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const pth = new URL(r.url()).pathname;
    if (pth === '/auth/v1/otp') return json(route, {});
    if (pth === '/auth/v1/verify') return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    if (pth === '/auth/v1/user') return json(route, user);
    if (pth.startsWith('/auth/v1/')) return json(route, {}, 404);
    if (pth === '/rest/v1/rpc/pro_experiment_state') return json(route, state);
    if (pth === '/rest/v1/rpc/start_space_trial') {
      started++;
      state = { ...state, can_start_trial: false, trial: { started_at: new Date().toISOString(), ends_at: new Date(Date.now() + 7 * DAY).toISOString(), active: true } };
      return json(route, state);
    }
    if (pth === '/rest/v1/rpc/count_pro_step') { counted.push(JSON.parse(r.postData()).p_step); return json(route, null); }
    if (pth === '/rest/v1/rpc/space_billing_status') return json(route, { space_id: HOME, pro: false, member_cap: 4, seats_used: 1, is_sponsor: false, subscription: null });
    if (pth === '/rest/v1/rpc/billing_founding_status') return json(route, { ends: '2027-03-31', annual_sold: 0, annual_cap: 1000, annual_open: true, lifetime_sold: 0, lifetime_cap: 300, lifetime_open: true, lifetime_early_cap: 100 });
    if (pth.startsWith('/rest/v1/rpc/')) return json(route, null);
    if (pth.startsWith('/rest/v1/')) {
      const table = pth.split('/').pop();
      if (r.method() !== 'GET') return json(route, []);
      const u = new URL(r.url());
      if (table === 'space_members' && u.searchParams.get('select')?.includes('spaces!inner'))
        return json(route, [{ role: 'owner', spaces: { id: HOME, name: 'Home', kind: 'household', archived_at: null } }]);
      const data = rows[table];
      const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object');
      if (table === 'profiles') return json(route, one ? data : [data]);
      if (one && table === 'space_members') return json(route, data[0]);
      return json(route, data ?? []);
    }
    return json(route, {}, 404);
  });
  const shot = async (name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `pro-moments-${name}.png`) }); };
  const sheet = (title) => p.getByRole('dialog').filter({ hasText: title });
  // Move this device's record as if time had passed.
  const age = (fn) => p.evaluate((src) => {
    const s = JSON.parse(localStorage.getItem('wcw-pro-moments'));
    // eslint-disable-next-line no-new-func
    localStorage.setItem('wcw-pro-moments', JSON.stringify(new Function('s', 'DAY', src)(s, 86400000)));
  }, fn);

  // On-device first run, then sign in: the account brings the group Home that Pat owns.
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.click('button:has-text("Try it without an account")');
  await p.fill('input[autocomplete="given-name"]', 'Pat');
  await p.click('button:has-text("Continue")');
  await p.click('button:has-text("Skip, I’ll send a free-time link instead")');
  await p.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await p.click('button:has-text("Start planning")');
  await p.waitForSelector('h1:has-text("Pat")');
  await p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await p.click('button:has-text("Sign in with email")');
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@example.com');
  await p.click('button:has-text("Email me a code")');
  await p.fill('input[aria-label="Sign-in code"]', '12345678');
  await p.waitForSelector('text=Signed in as');

  // 1. Welcome: the free trial, an honest timeline, no price.
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  ok(await p.locator('main [role=menu]').count() > 0, 'a to-do stands on Today, with its closed menu in the page');
  const welcome = sheet('Try Pro free in Home');
  await welcome.waitFor({ timeout: 15000 });
  ok(await welcome.locator('.pm-day').count() === 8 && await welcome.getByText(/^Reminder \w/).isVisible() && await welcome.getByText(/^Free again \w/).isVisible(), 'welcome sheet: 7 days and the day after as a strip, with the dates of the reminder and of Free again');
  ok(await welcome.getByRole('button', { name: 'Not now' }).isDisabled(), 'Not now waits for the close ring');
  ok(await welcome.getByText(/€|\$|Kč/).count() === 0, 'no price at sign-up');
  await p.waitForTimeout(500);
  await shot('welcome');
  await welcome.getByRole('button', { name: 'Start 7 free days' }).click();
  await p.getByText('Pro is on in Home for 7 days').first().waitFor({ timeout: 5000 });
  ok(started === 1, 'Start 7 free days starts the trial on the server');
  await p.waitForTimeout(1500);
  ok(counted.includes('moment_welcome_shown') && counted.includes('moment_welcome_started'), 'counts the welcome moment and the trial it started');

  // 2. Same day: nothing more, however often the app opens.
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(3500);
  ok(await p.getByRole('dialog').count() === 0, 'no second Pro sheet the same day');

  // 3. Day 5 of 7: two days left, the price for the whole space and Keep Pro.
  state = { ...state, trial: { ...state.trial, ends_at: new Date(Date.now() + 2 * DAY - 3600e3).toISOString() } };
  await age('return { ...s, lastAt: s.lastAt - 5 * DAY, firstSeen: s.firstSeen - 5 * DAY }');
  await p.reload({ waitUntil: 'networkidle' });
  const ending = sheet('2 days of Pro left in Home');
  await ending.waitFor({ timeout: 15000 });
  ok(/\/app\/pro\?space=.*&from=trial_ending/.test(await ending.getByRole('link', { name: 'Keep Pro' }).getAttribute('href')), 'day 5: Keep Pro opens the Pro page for Home');
  ok(await ending.getByText(/(39[.,]99|799)\D{0,3}\/ (year|rok)/).isVisible() && await ending.locator('.pm-day[data-today]').count() === 1, 'day 5: the price per year and today stamped on the strip');
  await p.waitForTimeout(500);
  await shot('trial-day5');
  await ending.getByRole('button', { name: 'Not now' }).click();

  // 4. Trial over: everything is still here.
  state = { ...state, trial: { ...state.trial, ends_at: new Date(Date.now() - 3600e3).toISOString(), active: false } };
  await age('return { ...s, lastAt: s.lastAt - 2 * DAY }');
  await p.reload({ waitUntil: 'networkidle' });
  const ended = sheet('Your Pro trial ended');
  await ended.waitFor({ timeout: 15000 });
  ok(await ended.getByText('Everything in Home is still here.', { exact: false }).isVisible(), 'trial ended: says nothing was lost');
  await shot('trial-ended');
  // The X waits: a tap in the first seconds does nothing, then it closes.
  const x = ended.getByRole('button', { name: 'Close' });
  ok(await x.getAttribute('aria-disabled') === 'true', 'X is marked not ready while its ring draws');
  await x.click({ force: true }); // a real tap: Playwright would otherwise wait for it to be ready
  await p.waitForTimeout(400);
  ok(await ended.isVisible(), 'X does nothing while its ring draws');
  await p.waitForTimeout(3000);
  await x.click();
  await ended.waitFor({ state: 'hidden', timeout: 3000 });
  ok(true, 'X closes once the ring is full');

  // 5. Later app opens: a reminder at most every 5 days; two Not now in a row pause it.
  await age('return { ...s, lastAt: s.lastAt - 6 * DAY, once: [...s.once], opens: [] }');
  await p.reload({ waitUntil: 'networkidle' });
  const remind = sheet('More with Pro in Home');
  await remind.waitFor({ timeout: 15000 });
  ok(true, 'a later app open reminds about Pro');
  await shot('open-reminder');
  await remind.getByRole('button', { name: 'Not now' }).click();
  await age('return { ...s, lastAt: s.lastAt - 6 * DAY, opens: s.opens.map((t) => t - 6 * DAY) }');
  await p.reload({ waitUntil: 'networkidle' });
  await sheet('More with Pro in Home').waitFor({ timeout: 15000 });
  await sheet('More with Pro in Home').getByRole('button', { name: 'Not now' }).click();
  const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-pro-moments')));
  ok(rec.pausedUntil && rec.pausedUntil - Date.now() > 20 * DAY, 'two Not now in a row pause the reminder for 21 days');

  // Pro chip at the top of Today (after a first time or plan together; this run has none, so it stays away).
  ok(await p.getByRole('link', { name: 'Pro', exact: true }).count() === 0, 'no Pro chip on Today before a first time together');

  ok(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
