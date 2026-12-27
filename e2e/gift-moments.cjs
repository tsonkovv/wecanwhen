// Gifted Pro notes (WCW-194, WCW-D114, Muse queue item 7 step 2).
// Run against the accounts build (scripts/e2e-cloud.mjs) made with
// NEXT_PUBLIC_PRO_EXPERIMENT=true. Supabase is intercepted: no real project,
// account, gift or payment is used; it stops before payment (reads the link only).
// Checks: 10 days before a year gift ends, whoever runs the space gets one plain
// heads-up (date, nothing lost, no price, no Not now), counted; not again; after the
// gift ends the space is Free and one "ended" note offers Pro with from=gift_ended.
// LANG_UI=cs shows the Czech sheets; DESKTOP=1 a laptop viewport; SCREENSHOT_DIR saves shots.
const { chromium, devices } = require('playwright');
const path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SCREENSHOT_DIR;
const LANG = process.env.LANG_UI || 'en';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const DAY = 24 * 3600 * 1000;

const T = {
  en: { ending: '11 days of gifted Pro left in Home', ended: 'Your gifted Pro ended', got: 'Got it', keep: 'Keep Pro', notNow: 'Not now', back: 'goes back to Free' },
  cs: { ending: 'V prostoru Domov zbývá 11 dní darovaného Pro', ended: 'Darované Pro skončilo', got: 'Rozumím', keep: null, notNow: 'Teď ne', back: 'vrátí na Free' },
}[LANG];

(async () => {
  const b = await chromium.launch();
  const dev = process.env.DESKTOP ? { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 } : devices['iPhone 13'];
  const ctx = await quiet(b, { ...dev, locale: 'en-IE', colorScheme: process.env.DARK ? 'dark' : 'light' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email })}.sig`;
  const HOME = '10000000-0000-4000-8000-000000000001';
  let state = { space_id: HOME, enabled: true, variant: 'trial', trial_days: 7, paid_pro: true, can_start_trial: false, trial: null };
  let giftEnds = new Date(Date.now() + 10 * DAY + 3600e3);
  let gifted = true;
  const counted = [];
  let started = 0;

  const U = user.id;
  const PAT = '00000000-0000-4000-8000-0000000000d1';
  const soon = new Date(Date.now() + 2 * DAY); soon.setHours(18, 0, 0, 0);
  const rows = {
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [{ id: HOME, name: 'Home', kind: 'household', owner_id: U, created_at: '2026-12-14T10:00:00Z' }],
    space_members: [
      { id: PAT, space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner' },
      { id: '00000000-0000-4000-8000-0000000000d2', space_id: HOME, user_id: null, display_name: 'Sam', role: 'member' },
    ],
    // Pat has marked time: the first value came before any offer.
    availability: [{ id: '20000000-0000-4000-8000-000000000001', space_id: HOME, member_id: PAT, starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 3 * 3600e3).toISOString(), status: 'free' }],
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
    if (pth === '/rest/v1/rpc/space_billing_status') return json(route, gifted
      ? { space_id: HOME, pro: true, member_cap: 8, seats_used: 2, is_sponsor: false, subscription: null, line: { kind: 'gift', ends_at: giftEnds.toISOString(), renews: false, payer: null, you_pay: false } }
      : { space_id: HOME, pro: false, member_cap: 4, seats_used: 2, is_sponsor: false, subscription: null, line: null });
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
  const tag = `${LANG}-${process.env.DESKTOP ? 'desktop' : 'phone'}${process.env.DARK ? '-dark' : ''}`;
  const shot = async (name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `gift-${name}-${tag}.png`) }); };
  const settle = () => p.waitForTimeout(3200); // ProMoments waits 2.5 s after the screen settles
  const sheet = (title) => p.getByRole('dialog').filter({ hasText: title });
  const age = (fn) => p.evaluate((src) => {
    const s = JSON.parse(localStorage.getItem('wcw-pro-moments'));
    // eslint-disable-next-line no-new-func
    localStorage.setItem('wcw-pro-moments', JSON.stringify(new Function('s', 'DAY', src)(s, 86400000)));
  }, fn);

  // On-device first run, then sign in: the account brings Home, which has a year gift ending in 10 days.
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
  if (LANG !== 'en') await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), LANG);

  // 1. Ending: one plain heads-up with the date; no price, no offer, no Not now.
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await settle();
  const ending = sheet(T.ending);
  ok(await p.locator('main [role=menu]').count() > 0, 'a to-do stands on Today, with its closed menu in the page');
  await ending.waitFor({ timeout: 8000 });
  ok(await ending.getByText(T.back, { exact: false }).isVisible(), 'ending: says the space goes back to Free on the date');
  ok(await ending.getByText(/€|\$|Kč/).count() === 0, 'ending: no price (Pro can\'t be bought while the gift runs)');
  ok(await ending.getByRole('button', { name: T.notNow }).count() === 0, 'ending: no Not now, only Got it');
  ok(await ending.locator('a[href^="/app/pro"]').count() === 0, 'ending: no link to checkout');
  await p.waitForTimeout(500);
  await shot('ending');
  await ending.getByRole('button', { name: T.got }).click();
  await ending.waitFor({ state: 'hidden', timeout: 3000 });
  await p.waitForTimeout(400);
  ok(counted.includes('moment_gift_ending_shown'), 'ending: shown counted');
  const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-pro-moments')));
  ok(Math.abs(rec.gifts[HOME] - giftEnds.getTime()) < 1000, 'the gift end date is remembered on this device');

  // 2. Not again for the same gift, even on a later day.
  await age('return { ...s, lastAt: s.lastAt - 2 * DAY }');
  await p.reload({ waitUntil: 'networkidle' });
  await settle();
  ok(await p.getByRole('dialog').count() === 0, 'ending: shown once per space');

  // 3. The gift ended 2 days ago: Home is Free again; one note offers Pro for Home.
  gifted = false;
  state = { ...state, paid_pro: false };
  await age('return { ...s, lastAt: s.lastAt - 2 * DAY, gifts: { "' + HOME + '": Date.now() - 2 * DAY } }');
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await settle();
  const ended = sheet(T.ended);
  await ended.waitFor({ timeout: 8000 });
  ok(await ended.getByText(/\/ (year|rok)/).count() > 0, 'ended: the price per year is on the note');
  const href = await ended.locator('a[href^="/app/pro"]').getAttribute('href');
  ok(/from=gift_ended/.test(href) && href.includes(HOME), 'ended: Keep Pro opens the Pro page for Home with from=gift_ended');
  await p.waitForTimeout(500);
  await shot('ended');
  await ended.getByRole('button', { name: T.notNow }).click();
  await p.waitForTimeout(400);
  ok(counted.includes('moment_gift_ended_shown') && counted.includes('moment_gift_ended_dismissed'), 'ended: shown and dismissed counted');

  ok(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
