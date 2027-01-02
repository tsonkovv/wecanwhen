// Profile pictures, free and Pro (WCW-218), signed in, Supabase intercepted with
// fictional data (build: see scripts/e2e-cloud.mjs).
//  - Free: day prints save; a night print is only tried on (nothing saved), with the way to Pro.
//  - Pro: a night print saves to the account.
//  - Pro ended: the night print stays, with a note before you change it.
//  - 320 px and Czech: nothing runs off the screen.
// SHOTS=dir keeps screenshots.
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
const U = '00000000-0000-4000-8000-000000000218';
const HOME = '00000000-0000-4000-8000-0000000002a8';
const M = '00000000-0000-4000-8000-0000000002b8';

async function open(b, { pro = false, avatar = null, lang = 'en', dark = false, width } = {}) {
  const dev = { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', colorScheme: dark ? 'dark' : 'light' };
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
  const st = { avatar, saves: [] };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: body === undefined ? '' : JSON.stringify(body) });
  await ctx.route(`${SB}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const url = new URL(r.url());
    const p = url.pathname;
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(route, user) : json(route, {}, 404);
    if (p === '/rest/v1/rpc/space_billing_status') return json(route, { space_id: HOME, pro, member_cap: 4, seats_used: 1, is_sponsor: false, subscription: null });
    if (p.startsWith('/rest/v1/rpc/')) return json(route, null, 204);
    if (p === '/rest/v1/profiles') {
      if (r.method() === 'PATCH') { const body = JSON.parse(r.postData() || '{}'); st.saves.push(body); if ('avatar' in body) st.avatar = body.avatar; return json(route, null, 204); }
      const row = { id: U, display_name: 'Pat', currency: 'EUR', avatar: st.avatar };
      return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? row : [row]);
    }
    if (p === '/rest/v1/space_members' && r.method() === 'GET') {
      if ((url.searchParams.get('select') || '').includes('spaces!inner')) return json(route, [{ role: 'owner', spaces: { id: HOME, name: 'Home', kind: 'couple', archived_at: null } }]);
      return json(route, [{ id: M, space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner', avatar: st.avatar }]);
    }
    if (p === '/rest/v1/spaces' && r.method() === 'GET') return json(route, [{ id: HOME, name: 'Home', kind: 'couple', owner_id: U, created_at: '2026-12-01T10:00:00Z' }]);
    if (p.startsWith('/rest/v1/')) return json(route, r.method() === 'GET' ? [] : null, r.method() === 'GET' ? 200 : 201);
    if (p.startsWith('/realtime/')) return route.abort();
    return json(route, {}, 404);
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(B + '/app/settings');
  await page.locator('#picture .avatar-grid').first().waitFor({ timeout: 20000 });
  return { ctx, page, st, errors, pic: page.locator('#picture') };
}
const shot = async (pic, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  // What a phone shows: the prints with their try-on row, once the opening splash is gone.
  await pic.page().waitForTimeout(2500);
  await pic.locator('#night-prints').evaluate((x) => window.scrollTo(0, x.getBoundingClientRect().top + window.scrollY - 330));
  await pic.page().waitForTimeout(300);
  await pic.page().screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

(async () => {
  const b = await chromium.launch();

  // ---- Free
  const F = await open(b);
  ok(await F.pic.getByRole('radio').count() === 27, 'initials, sixteen day prints and ten night prints');
  await F.pic.getByRole('radio', { name: 'Tortoise' }).click();
  await until(() => F.st.avatar === 'tortoise', 'tortoise saved');
  ok(true, 'free: a new day print saves to the account');
  const saves = F.st.saves.length;
  await F.pic.getByRole('radio', { name: 'Try on Stag, part of Pro' }).click();
  await F.pic.getByText('Only you see this for now.').waitFor();
  ok(await F.pic.getByRole('link', { name: 'See Pro' }).getAttribute('href') === '/app/pro', 'free: a night print is tried on, with the way to Pro');
  ok(await F.pic.getByRole('radio', { name: 'Tortoise' }).getAttribute('aria-checked') === 'true', 'the pick itself has not moved');
  await shot(F.pic, 'free-trying-light-390');
  await F.page.waitForTimeout(1500);
  ok(F.st.saves.length === saves && F.st.avatar === 'tortoise', 'nothing saved while trying on');
  await F.pic.getByRole('radio', { name: 'Tortoise' }).click();
  ok(await F.pic.getByText('Tap one to try it on.').isVisible(), 'tapping your own picture ends the try-on');
  ok(!F.errors.length, 'no errors: ' + F.errors.join());

  // ---- Pro
  const P = await open(b, { pro: true, dark: true });
  await until(async () => await P.pic.locator('[data-locked]').count() === 0, 'locks gone with Pro');
  ok(await P.pic.getByText('Part of Pro').count() === 0, 'Pro: no locks');
  await P.pic.getByRole('radio', { name: 'Whale' }).click();
  await until(() => P.st.avatar === 'whale', 'whale saved');
  ok(true, 'Pro: a night print saves to the account');
  await shot(P.pic, 'pro-dark-390');

  // ---- Pro ended
  const E = await open(b, { avatar: 'swan' });
  await E.pic.getByText(/Your night print stays yours/).waitFor({ timeout: 15000 });
  ok(await E.pic.getByRole('radio', { name: 'Swan', exact: true }).getAttribute('aria-checked') === 'true', 'after Pro: the night print stays, with a note before changing it');
  await shot(E.pic, 'after-pro-light-390');

  // ---- Small phone, every language
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
    const S = await open(b, { lang, width: 320, avatar: 'swan', dark: lang === 'cs' });
    // On a phone the pictures are rows you swipe through (WCW-220): yours is in view, and the last one can be reached.
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= document.documentElement.clientWidth + 1; };
    ok(await S.pic.locator('[role="radio"][aria-checked="true"]').evaluate(inView), `320 px ${lang}: the rows open on your own picture`);
    await S.pic.locator('[data-locked]').first().click();
    const wide = await S.page.evaluate(() => { const w = document.documentElement.clientWidth; return document.documentElement.scrollWidth > w || [...document.querySelectorAll('#picture *')].some((x) => !x.parentElement.closest('.avatar-grid') && x.getBoundingClientRect().right > w + 1); });
    ok(!wide, `320 px ${lang}: nothing runs off the screen`);
    await shot(S.pic, `free-${lang}-320`);
    for (const row of await S.pic.locator('.avatar-grid').all()) {
      await row.evaluate((r) => { r.scrollLeft = r.scrollWidth; });
      if (!await row.locator('> *').last().evaluate(inView)) throw new Error(`FAIL: 320 px ${lang}: the last picture can't be reached`);
    }
    ok(true, `320 px ${lang}: every row can be swiped to its last picture`);
    await S.ctx.close();
  }
  await b.close();
  console.log('avatars: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
