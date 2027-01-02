// Third shared space Pro offer (WCW-202, WCW-D120 M3) and the Free limit-hit counter (WCW-201).
// Run against the accounts build (scripts/e2e-cloud.mjs) made with
// NEXT_PUBLIC_PRO_EXPERIMENT=true and the triggers on (the default). Supabase is
// intercepted: no real project, account or payment; the test stops at the Pro page link.
// Checks: at the Free cap of 2 shared spaces "New" still works: it says why (banner) and counts
// limit_hit_space_cap; the space_cap sheet names the cap, offers Pro (not the trial: only paid Pro
// stops a space counting), lets you pick which space gets Pro, carries from=space_cap&plan=annual
// for the picked space, says joining is free, counts shown/dismissed; it waits its cool-down; it
// also shows while you already pay for a space you run (Pro per space, WCW-D120 M2 b, issue 370),
// offering only the spaces still on Free.
// LANG_UI=cs Czech; DESKTOP=1 laptop viewport; DARK=1; SCREENSHOT_DIR saves shots.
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
  en: { title: 'You already run 2 shared spaces', banner: 'Free includes 2 shared spaces you own. Delete one or join others’ spaces instead.', which: 'Which space gets Pro?', join: 'Or join someone else’s space: joining is always free.', seePro: 'See Pro', notNow: 'Not now', newBtn: 'New' },
  cs: { title: 'Už vedeš 2 sdílené prostory', banner: null, which: 'Který prostor dostane Pro?', join: 'Nebo se přidej k prostoru někoho jiného: přidat se je vždycky zdarma.', seePro: null, notNow: 'Teď ne', newBtn: null },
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
  const FAM = '10000000-0000-4000-8000-000000000002';
  const base = { enabled: true, variant: 'trial', trial_days: 7, paid_pro: false, can_start_trial: true, trial: null };
  const states = { [HOME]: { ...base, space_id: HOME }, [FAM]: { ...base, space_id: FAM } };
  const counted = [];
  const steps = [];

  const U = user.id;
  const PAT = '00000000-0000-4000-8000-0000000000d1';
  const PAT2 = '00000000-0000-4000-8000-0000000000d3';
  const soon = new Date(Date.now() + 2 * DAY); soon.setHours(18, 0, 0, 0);
  const rows = {
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [
      { id: HOME, name: 'Home', kind: 'household', owner_id: U, created_at: '2026-12-14T10:00:00Z' },
      { id: FAM, name: 'Family', kind: 'family', owner_id: U, created_at: '2026-12-14T11:00:00Z' },
    ],
    space_members: [
      { id: PAT, space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner' },
      { id: '00000000-0000-4000-8000-0000000000d2', space_id: HOME, user_id: null, display_name: 'Sam', role: 'member' },
      { id: PAT2, space_id: FAM, user_id: U, display_name: 'Pat', role: 'owner' },
      { id: '00000000-0000-4000-8000-0000000000d4', space_id: FAM, user_id: null, display_name: 'Mum', role: 'member' },
      { id: '00000000-0000-4000-8000-0000000000d5', space_id: FAM, user_id: null, display_name: 'Dad', role: 'member' },
    ],
    availability: [{ id: '20000000-0000-4000-8000-000000000001', space_id: HOME, member_id: PAT, starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 3 * 3600e3).toISOString(), status: 'free' }],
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
    if (pth === '/rest/v1/rpc/pro_experiment_state') { const id = JSON.parse(r.postData() || '{}').p_space; return json(route, states[id] ?? { ...base, space_id: id }); }
    if (pth === '/rest/v1/rpc/count_pro_step') { counted.push(JSON.parse(r.postData()).p_step); return json(route, null); }
    if (pth === '/rest/v1/rpc/count_together_step') { steps.push(JSON.parse(r.postData()).p_step); return json(route, null); }
    if (pth === '/rest/v1/rpc/space_billing_status') { const id = JSON.parse(r.postData() || '{}').p_space; return json(route, { space_id: id, pro: !!states[id]?.paid_pro, member_cap: 4, seats_used: 2, is_sponsor: false, subscription: null }); }
    if (pth === '/rest/v1/rpc/billing_founding_status') return json(route, { ends: '2027-03-31', annual_sold: 0, annual_cap: 1000, annual_open: true, lifetime_sold: 0, lifetime_cap: 300, lifetime_open: true, lifetime_early_cap: 100 });
    if (pth.startsWith('/rest/v1/rpc/')) return json(route, null);
    if (pth.startsWith('/rest/v1/')) {
      const table = pth.split('/').pop();
      if (r.method() !== 'GET') return json(route, []);
      const u = new URL(r.url());
      if (table === 'space_members' && u.searchParams.get('select')?.includes('spaces!inner'))
        return json(route, rows.spaces.map((s) => ({ role: 'owner', spaces: { id: s.id, name: s.name, kind: s.kind, archived_at: null } })));
      // Two spaces here: answer PostgREST eq./in. filters so each space gets its own rows.
      let data = rows[table];
      if (Array.isArray(data)) for (const [k, v] of u.searchParams) {
        if (v.startsWith('eq.')) data = data.filter((x) => !(k in x) || String(x[k]) === v.slice(3));
        else if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(','); data = data.filter((x) => !(k in x) || set.includes(String(x[k]))); }
      }
      const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object');
      if (table === 'profiles') return json(route, one ? data : [data]);
      if (one && table === 'space_members') return json(route, data[0]);
      return json(route, data ?? []);
    }
    return json(route, {}, 404);
  });
  const tag = `${LANG}-${process.env.DESKTOP ? 'desktop' : 'phone'}${process.env.DARK ? '-dark' : ''}`;
  const shot = async (name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `space-cap-${name}-${tag}.png`) }); };
  const sheet = () => p.getByRole('dialog').filter({ hasText: T.title });
  const rec = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-pro-moments') || 'null'));
  const settle = () => p.waitForTimeout(3200);
  const tapNew = async () => {
    await p.goto(B + '/app/spaces', { waitUntil: 'networkidle' });
    await settle();
    await p.getByRole('button', { name: T.newBtn || 'Nový', exact: true }).click();
  };

  // On-device first run, then sign in: the account brings Home (Pat + Sam).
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


  // 1. Two shared spaces you run, both Free: "New" still works, says why, counts the hit, offers Pro.
  await tapNew();
  if (T.banner) ok(await p.getByText(T.banner).isVisible(), 'at the cap, New says why (no greyed-out button)');
  const s = sheet();
  await s.waitFor({ timeout: 8000 });
  ok(true, 'space_cap: the sheet opens');
  ok(await s.locator('.pm-day').count() === 0 && await s.getByRole('button', { name: /free day/ }).count() === 0, 'no trial offer: only paid Pro stops a space counting');
  ok(await s.getByText(/(39[.,]99|799)\D{0,3}\/ (year|rok)/).count() > 0, 'the price of a year today is on the sheet, the same as on the Pro page');
  ok(await s.getByText(T.join).isVisible(), 'says joining is always free');
  const group = s.getByRole('radiogroup', { name: T.which });
  ok(await group.getByRole('radio').count() === 2, 'pick which space gets Pro: Home and Family');
  await p.waitForTimeout(500);
  await shot('sheet');
  await group.getByRole('radio').nth(1).check({ force: true }); // Family (its name is shown in the app's language)
  await p.waitForTimeout(200);
  const href = await s.locator('a[href^="/app/pro"]').getAttribute('href');
  ok(href.includes(FAM) && /from=space_cap/.test(href) && /plan=annual/.test(href), 'See Pro carries the picked space, from=space_cap and plan=annual');
  await shot('picked');
  await s.getByRole('button', { name: T.notNow }).click();
  await s.waitFor({ state: 'hidden', timeout: 3000 });
  await p.waitForTimeout(600);
  ok(counted.includes('moment_space_cap_shown') && counted.includes('moment_space_cap_dismissed'), 'shown and dismissed counted for space_cap');
  ok(steps.includes('limit_hit_space_cap'), 'limit_hit_space_cap counted (plain daily total)');
  const r = await rec();
  ok(r.triggers['space_cap:*'] > Date.now() - 60e3, 'one cool-down for the offer, not per space');

  // 2. Cool-down: next visit, tap again: the banner, no sheet.
  await tapNew();
  await p.waitForTimeout(1500);
  ok(await p.getByRole('dialog').count() === 0, 'waits its cool-down');

  // 3. Pro per space (WCW-D120 M2 b, issue 370): you pay for Home, the offer still shows, for Family only.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-pro-moments')); s.triggers = {}; localStorage.setItem('wcw-pro-moments', JSON.stringify(s)); });
  states[HOME] = { ...states[HOME], paid_pro: true, can_start_trial: false };
  await tapNew();
  const again = sheet();
  await again.waitFor({ timeout: 8000 });
  const href2 = await again.locator('a[href^="/app/pro"]').getAttribute('href');
  ok(href2.includes(FAM) && !href2.includes(HOME), 'already paying for Home: the offer still shows, for the space still on Free');

  ok(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
