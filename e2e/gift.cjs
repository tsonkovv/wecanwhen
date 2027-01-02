// Gift Pro (WCW-165, WCW-D100). Run against the accounts build (scripts/e2e-cloud.mjs)
// made with NEXT_PUBLIC_GIFTS=true. Supabase and Stripe are intercepted: no real
// project, account or payment is used.
// Checks: a gift link opens the page with the code filled in; redeeming puts Pro on the
// space the person runs; a wrong code says so plainly; buying opens Stripe Checkout for
// the picked gift in the visitor's currency; back from Stripe the new code shows, ready to send.
const { chromium, devices } = require('playwright');
const path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SCREENSHOT_DIR;
const DARK = !!process.env.DARK;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], colorScheme: DARK ? 'dark' : 'light', locale: process.env.LOCALE || 'en-US' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email })}.sig`;
  const HOME = '10000000-0000-4000-8000-000000000001';
  const CODE = 'K7QM4XRP9TWE';
  const U = user.id;
  const rows = {
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [{ id: HOME, name: 'Home', kind: 'household', owner_id: U, created_at: '2026-12-14T10:00:00Z' }],
    space_members: [{ id: '00000000-0000-4000-8000-0000000000d1', space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner' }],
  };
  let homePro = false;
  let gifts = [];
  const redeemed = [];
  const giftCalls = [];
  const cors = { 'access-control-allow-origin': '*' };
  await ctx.route('https://checkout.stripe.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stripe test checkout</h1>' }));
  await ctx.route(`${SB}/**`, (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const pth = new URL(r.url()).pathname;
    if (pth === '/auth/v1/otp') return json(route, {});
    if (pth === '/auth/v1/verify') return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    if (pth === '/auth/v1/user') return json(route, user);
    if (pth.startsWith('/auth/v1/')) return json(route, {}, 404);
    if (pth === '/functions/v1/billing-gift') {
      giftCalls.push(JSON.parse(r.postData()));
      return json(route, { url: 'https://checkout.stripe.com/c/pay/cs_test_gift1' });
    }
    if (pth === '/rest/v1/rpc/billing_founding_status') return json(route, { ends: '2027-03-31', annual_sold: 12, annual_cap: 1000, annual_open: true, lifetime_sold: 37, lifetime_cap: 300, lifetime_early_cap: 100, lifetime_open: true });
    if (pth === '/rest/v1/rpc/my_gifts') return json(route, gifts);
    if (pth === '/rest/v1/rpc/redeem_gift') {
      const body = JSON.parse(r.postData());
      if (body.p_code !== CODE) return json(route, { ok: false, error: 'bad_code' });
      redeemed.push(body);
      homePro = true;
      return json(route, { ok: true, kind: 'year', space_id: HOME, pro_until: new Date(Date.now() + 365 * 864e5).toISOString() });
    }
    if (pth === '/rest/v1/rpc/space_billing_status')
      return json(route, { space_id: HOME, pro: homePro, member_cap: homePro ? 8 : 4, seats_used: 1, is_sponsor: false, subscription: null, line: homePro ? { kind: 'gift', ends_at: new Date(Date.now() + 365 * 864e5).toISOString(), renews: false, payer: null, you_pay: false } : null });
    if (pth === '/rest/v1/rpc/pro_experiment_state') return json(route, { space_id: HOME, enabled: false });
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
  const shot = async (name) => {
    if (!SHOTS) return;
    await p.locator('.launch').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(SHOTS, `gift-${name}${DARK ? '-dark' : ''}.png`), fullPage: true });
  };

  // On-device first run, then sign in.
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

  // 0. The homepage offers it under the plans, and the button leads to the gift page (WCW-214).
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  const cta = p.locator('#pricing').getByRole('link', { name: 'Give Pro as a gift' });
  await cta.scrollIntoViewIfNeeded();
  if (SHOTS) await p.locator('.lp-gift').screenshot({ path: path.join(SHOTS, `gift-home${DARK ? '-dark' : ''}.png`) });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the homepage gift row fits the phone');
  await cta.click();
  await p.waitForURL('**/app/gift');
  ok(await p.getByRole('heading', { name: 'Give Pro' }).isVisible(), 'homepage "Give Pro as a gift" opens the gift page');

  // 1. The buy view: both gifts, euro by default for an EU browser, honest notes.
  await p.goto(B + '/app/gift', { waitUntil: 'networkidle' });
  await p.getByRole('heading', { name: 'Give Pro' }).waitFor();
  ok(await p.getByText('A year of Pro').first().isVisible() && await p.getByText('Pro for life').first().isVisible(), 'offers a year of Pro and Pro for life');
  ok(await p.getByText('Uses one of the 300 founding places', { exact: false }).isVisible(), 'lifetime gift says it takes a founding place');
  ok(await p.getByText(/\$39\.99 once/).isVisible() && await p.getByText(/\$99 once/).isVisible(), 'prices from the ladder and the server count (early-bird lifetime)');
  await shot('buy');

  // 2. Buying opens Stripe Checkout for the picked gift.
  await p.getByRole('radio', { name: 'Pro for life' }).check({ force: true });
  await p.getByRole('button', { name: /Continue to payment · \$99/ }).click();
  await p.waitForURL(/checkout\.stripe\.com/);
  ok(giftCalls.length === 1 && giftCalls[0].kind === 'lifetime' && giftCalls[0].currency === 'USD', 'checkout asked for a lifetime gift in the visitor currency');

  // 3. Back from Stripe: the code arrives (webhook) and is ready to send.
  gifts = [{ code: CODE, kind: 'lifetime', currency: 'USD', amount_minor: 9900, paid_at: new Date().toISOString(), redeemed: false, redeemed_at: null, refunded: false }];
  await p.goto(B + '/app/gift?checkout=success', { waitUntil: 'networkidle' });
  await p.getByText('K7QM-4XRP-9TWE').waitFor({ timeout: 10000 });
  ok(await p.getByText('Thank you. Your gift code is below', { exact: false }).isVisible(), 'thanks the buyer');
  ok(await p.getByRole('button', { name: 'Send gift' }).isVisible(), 'the code can be sent from here');
  await shot('bought');

  // 4. The gift link: code filled in from the #fragment, wrong code first, then the right one.
  await p.goto(B + '/app/gift#K7QM-4XRP-9TWX', { waitUntil: 'networkidle' });
  await p.getByRole('heading', { name: 'Use a gift code' }).waitFor();
  ok(await p.getByRole('textbox', { name: 'Gift code' }).inputValue() === 'K7QM-4XRP-9TWX', 'the link fills in the code');
  await p.getByRole('button', { name: 'Add Pro to Home' }).click();
  await p.getByText('That gift code doesn’t work').waitFor();
  ok(redeemed.length === 0, 'a wrong code changes nothing');
  await p.getByRole('textbox', { name: 'Gift code' }).fill('k7qm 4xrp 9twe');
  await shot('redeem');
  await p.getByRole('button', { name: 'Add Pro to Home' }).click();
  await p.getByText('Pro is on in Home. Enjoy it together.').waitFor();
  ok(redeemed.length === 1 && redeemed[0].p_space === HOME, 'redeem puts the gift on Home');
  ok(new URL(p.url()).hash === '', 'the code leaves the address bar after use');
  await shot('redeemed');

  // 5. Pro page: everyone in Home sees where Pro came from.
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  await p.getByText(/Pro, a gift · until/).first().waitFor({ timeout: 10000 });
  ok(true, 'Pro page shows "Pro, a gift · until …"');
  ok(await p.getByRole('link', { name: 'Give Pro as a gift' }).isVisible(), 'Pro page links to giving Pro');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
