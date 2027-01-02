// Notification preference centre (WCW-203, Muse item 12), signed in, Supabase intercepted
// with fictional data (build: see scripts/e2e-cloud.mjs).
//  - Pro: Follow my sleep shows the next quiet stretch; At most saves; one-tap mute from an
//    alert (?mute=polls) switches it off, counts an opt-out, Undo brings it back (opt-in).
//  - Opening the app from an alert (?wcwn=polls) counts one open and tidies the address.
//  - Free: Follow my sleep and At most are for everyone (WCW-D121).
//  - A server without the WCW-203 columns: the page still loads and saves, the new card hides.
// SHOTS=dir keeps screenshots (390 px light/dark, 320 px, Czech, free).
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SHOTS;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const until = async (fn, what, ms = 15000) => {
  const t = Date.now();
  for (;;) {
    try { if (await fn()) return; } catch {}
    if (Date.now() - t > ms) throw new Error('FAIL (timeout): ' + what);
    await new Promise((r) => setTimeout(r, 200));
  }
};

/** A sheet that stands still. While it slides in, a press can land on one row and the release on the next: nothing is chosen then. */
const arrived = (row) => row.evaluate(async (el) => {
  for (let was = NaN, now; ; was = now) {
    now = el.getBoundingClientRect().top;
    if (now === was && now < innerHeight) return;
    await new Promise((r) => setTimeout(r, 100));
  }
});

const U = '00000000-0000-4000-8000-000000000203';
const HOME = '00000000-0000-4000-8000-0000000002a1';
const M = '00000000-0000-4000-8000-0000000002b1';
// A night shift tonight (Prague, CET in winter): 20:00 → 07:00. Sleep after it: 07:00–14:00.
const pragueDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date(ms));
const NIGHT = { id: '00000000-0000-4000-8000-0000000002c1', space_id: HOME, member_id: M, status: 'busy', label: null,
  starts_at: new Date(`${pragueDay(Date.now())}T20:00:00+01:00`).toISOString(), ends_at: new Date(`${pragueDay(Date.now() + 86400000)}T07:00:00+01:00`).toISOString() };

async function open(b, { pro = true, centre = true, lang = 'en', dark = false, width, desktop = false } = {}) {
  const dev = { ...devices[desktop ? 'Desktop Chrome' : 'iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', colorScheme: dark ? 'dark' : 'light' };
  if (width) dev.viewport = { width, height: 780 };
  const ctx = await quiet(b, dev);
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user };
  await ctx.addInitScript(([s, l]) => {
    if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('wcw-auth', s); }
    if (l !== 'en') try { localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })); } catch {}
  }, [JSON.stringify(session), lang]);

  const st = {
    prefs: { plans: true, polls: true, whos_in: true, tasks: true, groceries: false, together: true, quiet_from: '22:00:00', quiet_to: '08:00:00', digest_at: '18:00:00',
      max_per_day: 5, sleep_aware: true, quiet_days: {} },
    saves: [], counts: [],
  };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route(`${SB}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const url = new URL(r.url());
    const p = url.pathname;
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(route, user) : json(route, {}, 404);
    if (p === '/rest/v1/rpc/space_billing_status') return json(route, { space_id: HOME, pro, member_cap: 4, seats_used: 2, is_sponsor: false, subscription: null });
    if (p === '/rest/v1/rpc/count_notify') { st.counts.push(JSON.parse(r.postData() || '{}')); return json(route, null, 204); }
    if (p.startsWith('/rest/v1/rpc/')) return json(route, null, 204);
    if (p === '/rest/v1/notification_prefs') {
      if (r.method() === 'GET') {
        const sel = url.searchParams.get('select') || '';
        if (!centre && sel.includes('max_per_day')) return json(route, { code: '42703', message: 'column notification_prefs.max_per_day does not exist' }, 400);
        const keep = Object.fromEntries(Object.entries(st.prefs).filter(([k]) => centre || !['max_per_day', 'sleep_aware', 'quiet_days'].includes(k)));
        return json(route, keep);
      }
      const body = JSON.parse(r.postData() || '{}');
      st.saves.push(body);
      Object.assign(st.prefs, body);
      return json(route, null, 201);
    }
    if (p === '/rest/v1/space_members' && r.method() === 'GET') {
      if ((url.searchParams.get('select') || '').includes('spaces!inner')) return json(route, [{ role: 'owner', spaces: { id: HOME, name: 'Home', kind: 'couple', archived_at: null } }]);
      return json(route, [{ id: M, space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner', avatar: null }]);
    }
    if (p === '/rest/v1/spaces' && r.method() === 'GET') return json(route, [{ id: HOME, name: 'Home', kind: 'couple', owner_id: U, created_at: '2026-12-01T10:00:00Z' }]);
    if (p === '/rest/v1/availability' && r.method() === 'GET') return json(route, [NIGHT]);
    if (p === '/rest/v1/profiles') return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? { id: U, display_name: 'Pat' } : [{ id: U, display_name: 'Pat' }]);
    if (p.startsWith('/rest/v1/')) return json(route, r.method() === 'GET' ? [] : null, r.method() === 'GET' ? 200 : 201);
    if (p.startsWith('/realtime/')) return route.abort();
    return json(route, {}, 404);
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, st, errors };
}

const shot = async (page, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

(async () => {
  const b = await chromium.launch();

  // ---- Pro, English
  const A = await open(b);
  await A.page.goto(B + '/app/notifications');
  const card = A.page.getByText('Shifts and sleep');
  await card.waitFor({ timeout: 20000 });
  ok(true, 'signed in: Shifts and sleep card');
  const sleep = A.page.getByRole('switch', { name: /Follow my sleep/ });
  await until(async () => (await sleep.isEnabled()) && (await sleep.isChecked()), 'Follow my sleep on and usable with Pro');
  ok(true, 'Follow my sleep on with Pro');
  await A.page.getByText(/Next quiet stretch: (Today|Tomorrow), 0?7:00 to 14:00\./).waitFor({ timeout: 15000 });
  ok(true, 'names the next quiet stretch after tonight\'s night shift (from the synced shifts)');
  await until(() => A.st.saves.some((s) => Object.values(s.quiet_days || {}).some((d) => JSON.stringify(d).includes('07:00'))), 'fresh stretches saved after sync');
  ok(true, 'saves the fresh quiet stretches once the shifts have synced');
  await shot(A.page, 'centre-pro-light-390');

  // At most: 2 a day.
  const atMost = A.page.getByRole('combobox', { name: 'At most' });
  await atMost.click();
  const two = A.page.getByRole('option', { name: '2 a day' });
  await arrived(two);
  await two.click();
  await until(async () => /2 a day/.test(await atMost.innerText()), 'the field shows the choice');
  await until(() => A.st.saves.some((s) => s.max_per_day === 2), 'At most 2 saved');
  ok(true, 'At most saves to the account');

  // Off: stretches cleared with it.
  await sleep.click();
  await until(() => A.st.saves.some((s) => s.sleep_aware === false && JSON.stringify(s.quiet_days) === '{}'), 'Follow my sleep off clears stretches');
  ok(true, 'turning Follow my sleep off clears its quiet stretches');
  await sleep.click();
  await until(() => A.st.prefs.sleep_aware === true && JSON.stringify(A.st.prefs.quiet_days).includes('14:00'), 'Follow my sleep on saves stretches');
  ok(await A.page.getByText(/Next quiet stretch/).isVisible(), 'on again: saves this phone\'s stretches and names the next one');

  // One-tap mute from an alert, then Undo.
  A.st.counts.length = 0;
  await A.page.goto(B + '/app/notifications?mute=polls');
  await A.page.getByText('Poll alerts are off.').first().waitFor({ timeout: 15000 });
  await until(() => A.st.saves.some((s) => s.polls === false), 'polls off saved');
  ok(!A.page.url().includes('mute='), 'mute switch leaves the address');
  ok(A.st.counts.some((c) => c.p_type === 'polls' && c.p_what === 'optout'), 'opt-out counted for polls');
  ok(!(await A.page.getByRole('switch', { name: /^Polls/ }).isChecked()), 'Polls switch shows off');
  await shot(A.page, 'centre-muted-toast');
  await A.page.getByRole('button', { name: 'Undo' }).click();
  await until(() => A.st.prefs.polls === true, 'Undo turns polls back on');
  ok(A.st.counts.some((c) => c.p_type === 'polls' && c.p_what === 'optin'), 'Undo counted as opt-in');

  // Opened from an alert.
  A.st.counts.length = 0;
  await A.page.goto(B + '/app/spaces?wcwn=polls,nope');
  await until(() => A.st.counts.some((c) => c.p_type === 'polls' && c.p_what === 'open'), 'open counted');
  ok(A.st.counts.filter((c) => c.p_what === 'open').length === 1, 'one open, unknown types ignored');
  await until(() => !A.page.url().includes('wcwn'), 'tag stripped');
  ok(true, 'address tidied after an alert open');
  ok(A.errors.length === 0, `no page errors (${A.errors.join('; ')})`);
  await A.ctx.close();

  // ---- Screens: dark, 320 px, Czech
  for (const [name, o] of [['centre-pro-dark-390', { dark: true }], ['centre-pro-light-320', { width: 320 }], ['centre-pro-cs-390', { lang: 'cs' }], ['centre-pro-desktop', { desktop: true }], ['centre-pro-cs-desktop', { desktop: true, lang: 'cs' }]]) {
    const S = await open(b, o);
    await S.page.goto(B + '/app/notifications');
    await S.page.getByRole('switch').nth(3).waitFor({ timeout: 20000 });
    if (o.lang === 'cs') ok(await S.page.getByText('Směny a spánek').isVisible(), 'Czech: Shifts and sleep translated');
    if (o.width === 320) {
      const over = await S.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      ok(!over, '320 px: nothing runs off the side');
    }
    await shot(S.page, name);
    ok(S.errors.length === 0, `${name}: no page errors`);
    await S.ctx.close();
  }

  // ---- Free
  const F = await open(b, { pro: false });
  await F.page.goto(B + '/app/notifications');
  await F.page.getByText('Shifts and sleep').waitFor({ timeout: 20000 });
  const fs2 = F.page.getByRole('switch', { name: /Follow my sleep/ });
  ok(await fs2.isEnabled(), 'free: Follow my sleep is for everyone (Plamen 2026-12-20)');
  ok(!(await F.page.getByText('Shifts and sleep').locator('..').getByText('Pro', { exact: true }).count()), 'free: no Pro badge on Shifts and sleep');
  ok(await F.page.getByRole('combobox', { name: 'At most' }).isEnabled(), 'free: At most is for everyone');
  await shot(F.page, 'centre-free-light-390');
  await F.ctx.close();

  // ---- Server without the WCW-203 columns
  const O = await open(b, { centre: false });
  await O.page.goto(B + '/app/notifications');
  await O.page.getByRole('switch', { name: /^Polls/ }).waitFor({ timeout: 20000 });
  ok(!(await O.page.getByText('Shifts and sleep').count()), 'old server: new card hidden');
  await O.page.getByRole('switch', { name: /^Polls/ }).click();
  await until(() => O.st.saves.length > 0, 'old server: save sent');
  ok(!('max_per_day' in O.st.saves[0]) && O.st.saves[0].polls === false, 'old server: saves only the old choices');
  ok(O.errors.length === 0, 'old server: no page errors');
  await O.ctx.close();

  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
