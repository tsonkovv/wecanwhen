// Contextual Pro offers after the aha (WCW-189, WCW-D111, Muse queue item 5).
// Run against the accounts build (scripts/e2e-cloud.mjs) made with
// NEXT_PUBLIC_PRO_EXPERIMENT=true and the triggers on (the default).
// Supabase is intercepted: no real project, account or payment is used; the
// test stops before payment (it only reads the Pro page link).
// Checks: no Pro sheet after setup or on a plain app open (aha only); "It happened" on
// Today, with a to-do on the screen, opens one offer naming the exact Pro action, with price, quoted
// trial/cancel terms and a refunds link; the X works at once; one offer per
// visit; dismiss and start are counted per trigger; a plans offer carries
// from=<trigger>&plan=annual; the same trigger waits its cool-down; two Not now
// pause it; paid spaces never see one.
// LANG=cs shows the Czech sheet; DESKTOP=1 a laptop viewport; SCREENSHOT_DIR saves shots.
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
/** An English text of the app in the language of this run. */
const say = (key) => (LANG === 'en' ? key : require(`../src/lib/i18n/messages/${LANG}.json`)[key]);

const T = {
  en: { happened: 'It happened', kept: 'Kept. Want the next one sooner?', rota: 'Your rota is in', sunday: 'This week has a plan', limit: 'Home is full on Free', start: 'Start 7 free days', notNow: 'Not now', close: 'Close', refunds: 'How refunds work', seePro: 'See Pro', on: 'Pro is on in Home for 7 days' },
  cs: { happened: 'Vyšlo to', kept: 'Splněno. Chceš ten další dřív?', rota: 'Rozpis směn je uložený', sunday: 'This week has a plan', limit: 'Prostor Domov je ve Free plný', start: null, notNow: null, close: null, refunds: 'Jak funguje vracení peněz', seePro: null, on: null },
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
  let state = { space_id: HOME, enabled: true, variant: 'trial', trial_days: 7, paid_pro: false, can_start_trial: true, trial: null };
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
      { id: '00000000-0000-4000-8000-0000000000d2', space_id: HOME, user_id: '00000000-0000-4000-8000-000000000002', display_name: 'Sam', role: 'member' }, // has joined: Pro waits for that (WCW-252)
    ],
    // Pat has marked time. That is not a time together yet: Pro waits for the first shared time or plan (WCW-252).
    availability: [{ id: '20000000-0000-4000-8000-000000000001', space_id: HOME, member_id: PAT, starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 3 * 3600e3).toISOString(), status: 'free' }],
    events: [],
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
    if (pth === '/rest/v1/rpc/space_billing_status') return json(route, { space_id: HOME, pro: false, member_cap: 4, seats_used: 2, is_sponsor: false, subscription: null });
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
  const shot = async (name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `pro-trigger-${name}-${tag}.png`) }); };
  const sheet = (title) => p.getByRole('dialog').filter({ hasText: title });
  const fire = (trigger, spaceId = HOME) => p.evaluate(([t, id]) => window.dispatchEvent(new CustomEvent('wcw-pro-trigger', { detail: { trigger: t, spaceId: id, delayMs: 0 } })), [trigger, spaceId]);
  const rec = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-pro-moments') || 'null'));
  const age = (fn) => p.evaluate((src) => {
    const s = JSON.parse(localStorage.getItem('wcw-pro-moments'));
    // eslint-disable-next-line no-new-func
    localStorage.setItem('wcw-pro-moments', JSON.stringify(new Function('s', 'DAY', src)(s, 86400000)));
  }, fn);
  const settle = () => p.waitForTimeout(3200); // ProMoments waits 2.5 s after the screen settles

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

  // 1. Aha only: no welcome sheet after setup, nothing on a plain app open.
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await settle();
  ok(await p.getByRole('dialog').count() === 0, 'aha only: no Pro sheet after setup or on a plain app open');
  ok(!counted.some((s) => /welcome|open|joined/.test(s)), 'no welcome / open / joined moment counted');
  ok(await p.locator('main a[href^="/app/pro"]').count() === 0, 'and no word about Pro on Today while no time together was found');
  ok(await p.locator('main [role=menu]').count() > 0, 'a to-do stands on Today, with its closed menu in the page');
  // Yesterday's dinner: the first plan together.
  const dinner = new Date(Date.now() - DAY); dinner.setHours(18, 0, 0, 0);
  rows.events = [{ id: '30000000-0000-4000-8000-000000000001', space_id: HOME, title: 'Dinner', starts_at: dinner.toISOString(), ends_at: new Date(dinner.getTime() + 2 * 3600e3).toISOString(), all_day: false, note: null, from_poll_id: null }];
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => localStorage.getItem('wcw-data-v1').includes('Dinner'), null, { timeout: 8000 });
  await p.reload({ waitUntil: 'networkidle' }); // Today asks about it when it opens
  // Today together asks it in its own card, where it is on (WCW-261).
  const asked = p.getByTestId('day-asked').or(p.getByTestId('kept-prompt'));
  await asked.waitFor({ timeout: 8000 });
  await settle();
  ok(await p.getByRole('dialog').count() === 0, 'still nothing by itself with a plan together');
  // The timeline is the one card Pro adds to here, so the trial is offered in it, once, with its terms (WCW-226).
  if (LANG === 'en') {
    const line = p.locator('.today-widget[data-widget="shifts"] .pro-line');
    ok(await line.getByRole('link', { name: 'Try Pro free for 7 days' }).count() === 1 && /No card needed\. Nothing to cancel\./.test(await line.innerText()), 'Today offers the trial in the timeline, with its terms');
    ok(await p.locator('main .today-widget a[href^="/app/pro"]').count() === 1 && await p.getByTestId('today-pro').count() === 0, 'and on no other card of Today');
    // "Try Pro" at the top took so much of the line that the greeting and the day under it stood in a narrow column.
    const hi = await p.locator('main h1').boundingBox(), chip = await p.locator('.pro-chip').boundingBox();
    ok(hi.width > 300 && hi.y >= chip.y + chip.height, `"Try Pro" stands on the line of the date, the greeting has the whole width (${Math.round(hi.width)} px)`);
    const phone = p.viewportSize(), over = [];
    await p.setViewportSize({ width: 320, height: 760 });
    for (const lang of ['cs', 'pl', 'uk', 'bg', 'en']) {
      await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), lang);
      await p.reload();
      await p.locator('.pro-chip').waitFor();
      await p.waitForFunction((l) => document.documentElement.lang === l, lang);
      const m = await p.evaluate(() => { const row = document.querySelector('.page-head-main > :first-child'); return { past: Math.round(row.lastElementChild.getBoundingClientRect().right - row.getBoundingClientRect().right), high: Math.round(row.getBoundingClientRect().height) }; });
      if (m.past > 0 || m.high > 50) over.push(`${lang} ${JSON.stringify(m)}`);
    }
    ok(!over.length, `320 px, five languages: the date, "Try Pro" and settings share one line ${over.join(' | ')}`);
    await p.setViewportSize(phone);
  }

  // 2. Plan kept: the trial offer names the exact next step, terms quoted, X closes at once.
  // For real, once: fired by hand it passed while nobody ever saw it (WCW-252).
  await asked.getByRole('checkbox', { name: new RegExp(`^${T.happened}`) }).or(asked.getByRole('button', { name: T.happened })).click();
  const kept = sheet(T.kept);
  await kept.waitFor({ timeout: 8000 });
  ok(await kept.locator('.pm-day').count() === 8, 'kept: the 7 free days as a strip, and the day the space is Free again');
  ok(await kept.getByText(/€|\$|Kč/).count() > 0, 'kept: the price is on the sheet');
  ok(await kept.getByRole('link', { name: T.refunds }).getAttribute('href') === '/terms#refunds', 'kept: refunds link to /terms#refunds');
  if (LANG === 'en') ok(await kept.getByText('Every shared space can try Pro free for 7 days, without a card; when the trial ends, nothing is charged and the space goes back to Free.').isVisible(), 'kept: trial sentence quoted from /terms');
  const x = kept.getByRole('button', { name: T.close || 'Zavřít' });
  ok(await x.getAttribute('aria-disabled') !== 'true', 'X works at once (no wait)');
  await p.waitForTimeout(500);
  await shot('kept');
  await x.click();
  await kept.waitFor({ state: 'hidden', timeout: 3000 });
  await p.waitForTimeout(400);
  ok(counted.includes('moment_kept_shown') && counted.includes('moment_kept_dismissed'), 'kept: paywall_view and dismiss counted by trigger');

  // 3. One offer per visit: another aha in the same visit shows nothing.
  await fire('sunday');
  await p.waitForTimeout(1500);
  ok(await p.getByRole('dialog').count() === 0, 'max one Pro offer per visit');

  // 4. New visit, rota kept going: start the trial; the app goes straight to the what-if.
  // For real too: the sheet that filled the rota is still on its way out when the offer comes (WCW-252).
  await p.goto(B + '/app/paint', { waitUntil: 'networkidle' });
  await settle();
  await p.getByRole('button', { name: say('Common rotas') }).click();
  await p.getByRole('button', { name: say('Fill and keep going') }).click();
  const rota = sheet(T.rota);
  await rota.waitFor({ timeout: 8000 });
  await p.waitForTimeout(500);
  await shot('rota');
  if (LANG === 'en') {
    await rota.getByRole('button', { name: T.start }).click();
    await p.getByText(T.on).first().waitFor({ timeout: 5000 });
    await p.waitForURL(/\/app\/find-time\?whatif=1/, { timeout: 5000 });
    ok(started === 1, 'rota: Start 7 free days starts the trial on the server');
    ok(true, 'rota: after the trial starts the app opens the what-if (exact action)');
    await p.waitForTimeout(800);
    ok(counted.includes('moment_rota_shown') && counted.includes('moment_rota_started'), 'rota: paywall_view and trial_start counted by trigger');

    // 5. During the trial no offer; after it, a plans offer carries the trigger and plan to the Pro page.
    await p.goto(B + '/app', { waitUntil: 'networkidle' });
    await settle();
    await fire('sunday');
    await p.waitForTimeout(1500);
    ok(await p.getByRole('dialog').count() === 0, 'no offer while a trial runs');

    // The Pro page promises it: "2 days of Pro left", also with a to-do on Today (WCW-252). Then the note that it ended.
    state = { ...state, trial: { ...state.trial, ends_at: new Date(Date.now() + 2 * DAY - 3600e3).toISOString() } };
    await age('return { ...s, lastAt: s.lastAt - 5 * DAY, firstSeen: s.firstSeen - 5 * DAY }');
    await p.goto(B + '/app', { waitUntil: 'networkidle' });
    ok(await p.locator('main [role=menu]').count() > 0, 'the to-do is still on Today');
    await sheet('2 days of Pro left in Home').waitFor({ timeout: 15000 });
    ok(true, 'the promised reminder opens two days before the trial ends');
    await sheet('2 days of Pro left in Home').getByRole('button', { name: T.notNow }).click();
    state = { ...state, trial: { ...state.trial, ends_at: new Date(Date.now() - 3600e3).toISOString(), active: false } };
    await age('return { ...s, lastAt: s.lastAt - 2 * DAY }');
    await p.goto(B + '/app', { waitUntil: 'networkidle' });
    await sheet('Your Pro trial ended').waitFor({ timeout: 15000 });
    ok(true, 'and the note that it ended, too');
    state = { ...state, trial: { ...state.trial, ends_at: new Date(Date.now() - 8 * DAY).toISOString(), active: false } };
  }
  if (LANG !== 'en') state = { ...state, can_start_trial: false, trial: { started_at: new Date(Date.now() - 16 * DAY).toISOString(), ends_at: new Date(Date.now() - 9 * DAY).toISOString(), active: false } };
  await age('return { ...s, lastAt: s.lastAt === null ? null : s.lastAt - 8 * DAY, once: [...s.once, "trial_ended:' + HOME + '"] }');
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await settle();
  ok(await p.getByRole('dialog').count() === 0, 'no unasked sheet on open (trial ended note already seen)');
  await fire('limit');
  const limit = sheet(T.limit);
  await limit.waitFor({ timeout: 8000 });
  const href = await limit.locator('a[href^="/app/pro"]').getAttribute('href');
  ok(/from=limit/.test(href) && /plan=annual/.test(href) && href.includes(HOME), 'limit: See Pro carries from=limit&plan=annual for Home (intent kept to checkout)');
  if (LANG === 'en') ok(await limit.getByText('You can cancel at any time in Manage billing; Pro stays on until the end of the period you paid for and is not charged again.').isVisible(), 'limit: cancel sentence quoted from /terms');
  ok(await limit.getByText(/(39[.,]99|799)\D{0,4}\/ (year|rok)/).count() > 0, 'limit: the price of a year today is on the sheet, the same as on the Pro page');
  await p.waitForTimeout(500);
  await shot('limit');
  await limit.getByRole('button', { name: T.notNow || 'Teď ne' }).click();

  // 6. Two Not now in a row pause the trigger; cool-down per space.
  let r = await rec();
  ok(r.triggers[`limit:${HOME}`] > Date.now() - 60e3, 'limit recorded for Home');
  await p.reload({ waitUntil: 'networkidle' });
  await settle();
  await fire('limit');
  await p.waitForTimeout(1500);
  ok(await p.getByRole('dialog').count() === 0, 'same trigger, same space: waits its cool-down');
  await age('return { ...s, triggers: { "limit:' + HOME + '": Date.now() - 8 * DAY } }');
  await p.reload({ waitUntil: 'networkidle' });
  await settle();
  await fire('limit');
  await sheet(T.limit).waitFor({ timeout: 8000 });
  await sheet(T.limit).getByRole('button', { name: T.notNow || 'Teď ne' }).click();
  r = await rec();
  ok(r.triggerPaused.limit - Date.now() > 29 * DAY, 'two Not now in a row pause that trigger for 30 days');

  // 7. Grandfathered: a paid space never sees an offer.
  state = { ...state, paid_pro: true };
  await p.reload({ waitUntil: 'networkidle' });
  await settle();
  await fire('sunday');
  await p.waitForTimeout(1500);
  ok(await p.getByRole('dialog').count() === 0, 'paid space: no offer');

  ok(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
