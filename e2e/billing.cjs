// Pro purchase form (WCW-010). Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co, any publishable key and
// NEXT_PUBLIC_BILLING_ENABLED=true. Supabase and Stripe are intercepted here:
// no real project, account or payment is used.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email })}.sig`;
  const HOME = '10000000-0000-4000-8000-000000000001';
  const CLUB = '10000000-0000-4000-8000-000000000002';
  const CLIMB = '10000000-0000-4000-8000-000000000003';
  let climbRun = false; // WCW-D120 M2 b: Pat also runs a second shared space
  let foundingOn = false;
  const counts = [];
  let homePro = false;
  let homePastDue = false; // WCW-D117: Pat's renewal for Home failed 2 days ago
  const checkoutBodies = [];
  const portalBodies = [];

  await ctx.route(`${SB}/auth/v1/**`, (route) => {
    const path = new URL(route.request().url()).pathname.replace('/auth/v1', '');
    if (path === '/otp') return json(route, {});
    if (path === '/verify') return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    if (path === '/user') return json(route, user);
    return json(route, {}, 404);
  });
  await ctx.route(`${SB}/rest/v1/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/space_members') && u.searchParams.get('select')?.includes('spaces!inner')) {
      return json(route, [
        { role: 'owner', spaces: { id: HOME, name: 'Home', kind: 'household', archived_at: null } },
        { role: 'member', spaces: { id: CLUB, name: 'Book club', kind: 'friends', archived_at: null } },
        ...(climbRun ? [{ role: 'owner', spaces: { id: CLIMB, name: 'Climbing', kind: 'friends', archived_at: null } }] : []),
      ]);
    }
    if (u.pathname.endsWith('/rpc/count_checkout_opened')) {
      counts.push(JSON.parse(route.request().postData()));
      return json(route, null);
    }
    if (u.pathname.endsWith('/rpc/billing_founding_status')) {
      // Every founding place of the year taken; lifetime opens for the second half of the walk.
      return json(route, { ends: '2027-03-31', annual_sold: 1000, annual_cap: 1000, annual_open: false, lifetime_sold: 3, lifetime_cap: 300, lifetime_open: foundingOn, lifetime_early_cap: 100 });
    }
    if (u.pathname.endsWith('/rpc/space_billing_status')) {
      const id = JSON.parse(route.request().postData()).p_space;
      const pro = id === HOME && homePro;
      const line = pro ? { kind: 'subscription', payer: 'Pat', you_pay: true, ends_at: '2027-01-19T12:00:00Z', renews: true } : null;
      const subscription = pro && homePastDue
        ? { status: 'past_due', interval: 'month', currency: 'EUR', unit_amount_minor: 499, cancel_at_period_end: false, current_period_end: '2027-01-19T12:00:00Z', past_due_since: new Date(Date.now() - 2 * 864e5).toISOString(), revoked: false }
        : null;
      return json(route, { space_id: id, pro, member_cap: pro ? 8 : 4, seats_used: 2, is_sponsor: pro, line, subscription });
    }
    return json(route, route.request().method() === 'GET' ? [] : null);
  });
  await ctx.route(`${SB}/functions/v1/billing-checkout`, (route) => {
    checkoutBodies.push({ body: JSON.parse(route.request().postData()), auth: route.request().headers().authorization });
    return json(route, { url: 'https://checkout.stripe.com/c/pay/cs_test_e2e' });
  });
  await ctx.route(`${SB}/functions/v1/billing-portal`, (route) => {
    portalBodies.push(JSON.parse(route.request().postData() || '{}'));
    return json(route, { url: 'https://billing.stripe.com/p/session/test_e2e' });
  });
  await ctx.route('https://billing.stripe.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stripe test portal</h1>' }));
  let stripeOpened = false;
  await ctx.route('https://checkout.stripe.com/**', (route) => { stripeOpened = true; return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stripe test checkout</h1>' }); });

  // Not signed in: the form points to sign-in instead of a dead button.
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.click('button:has-text("Try it without an account")'); // on-device first run (WCW-043: sign-up is the default)
  await p.fill('input[autocomplete="given-name"]', 'Pat');
  await p.click('button:has-text("Continue")');
  await p.click('button:has-text("Skip, I’ll send a free-time link instead")');
  await p.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await p.click('button:has-text("Start planning")');
  await p.waitForSelector('h1:has-text("Pat")');
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  ok(await p.getByRole('link', { name: 'Sign in to get Pro' }).count() === 1, 'signed out: Pro offers sign-in, not a purchase');
  // Pro / Free switch (WCW-110): Pro rows fall away, Free's take their place, and come back on Pro.
  const proRow = p.getByText('A shared monthly budget that updates live');
  ok(await proRow.isVisible(), 'Pro page lists what Pro includes');
  ok(await p.getByText('Ten more profile pictures, printed in gold').isVisible(), 'and names the gold profile pictures (WCW-218)');
  await p.getByRole('radio', { name: 'Free' }).click({ force: true });
  ok(await p.locator('.pro-compare[data-falling]').count() === 1, 'switching to Free: the Pro rows fall away first');
  await p.getByText('Your personal space, always free').waitFor({ timeout: 3000 });
  ok(await proRow.count() === 0 && await p.getByText(/Pro features stay behind on Free/).isVisible(), 'Free shows what stays free and how many Pro features stay behind');
  await p.getByRole('radio', { name: 'Pro' }).click({ force: true });
  ok(await proRow.isVisible(), 'back on Pro the Pro rows return at once');

  // A full Free space the person owns offers Pro; the same space with Pro takes more people.
  const FULL = '10000000-0000-4000-8000-0000000000f1';
  await p.evaluate((id) => {
    const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const members = [{ id: 'me', name: 'Pat' }, ...['A', 'B', 'C'].map((n, i) => ({ id: `20000000-0000-4000-8000-00000000000${i}`, name: n }))];
    d.spaces.push({ id, name: 'Big family', kind: 'family', owner: 'me', createdAt: Date.now(), members });
    localStorage.setItem('wcw-data-v1', JSON.stringify(d));
  }, FULL);
  await p.goto(B + `/app/space?id=${FULL}&tab=people`, { waitUntil: 'networkidle' });
  const seePro = p.getByRole('link', { name: 'See Pro' });
  await seePro.waitFor({ timeout: 10000 });
  ok((await seePro.getAttribute('href')) === `/app/pro?space=${FULL}`, 'full Free space shows "See Pro" for that space');
  ok(await p.getByText('4 of 4 people on Free').count() === 1, 'people count says 4 of 4 on Free');

  // Sign in with the email code.
  await p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await p.click('button:has-text("Sign in with email")');
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@example.com');
  await p.click('button:has-text("Email me a code")');
  await p.fill('input[aria-label="Sign-in code"]', '12345678'); // a full code signs in by itself
  await p.waitForSelector('text=Signed in as');

  // Signed in: only the space Pat runs is offered.
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  const buy = p.getByRole('button', { name: /Continue to payment/ });
  await buy.waitFor({ timeout: 10000 });
  ok(await buy.isEnabled(), 'signed in: purchase button is enabled');
  ok(/start Pro right away/.test(await p.locator('#withdrawal-request').innerText()), 'the request to start Pro now sits by the pay button (withdrawal terms)');
  ok(await p.getByText('Space to upgrade').count() === 0, 'one eligible space (member-only space is not offered), no picker');
  await buy.click();
  await p.waitForURL('https://checkout.stripe.com/**', { timeout: 10000 });
  ok(stripeOpened, 'opens Stripe hosted Checkout');
  ok(checkoutBodies.length === 1 && checkoutBodies[0].body.space_id === HOME && checkoutBodies[0].body.plan === 'annual'
    && checkoutBodies[0].auth === `Bearer ${jwt}`, 'checkout request carries only space, plan, currency and the user token');

  // Back from Stripe: the page waits for the webhook and then shows Pro on.
  await p.goto(B + `/app/pro?checkout=success&space=${HOME}`, { waitUntil: 'networkidle' });
  ok(await p.getByText('Stripe has your payment').count() === 1, 'success return shows the payment banner');
  homePro = true; // the webhook has now switched Pro on
  await p.getByText('Pro is on in Home').waitFor({ timeout: 15000 });
  ok(true, 'Pro status appears once the server confirms it');
  // WCW-163: the status line says who pays and when it renews; Manage billing for the payer.
  const statusLine = p.getByTestId('pro-status-line');
  await statusLine.waitFor({ timeout: 10000 });
  const lineText = await statusLine.innerText();
  ok(/Home · Pro · you pay · renews (19 Jan|Jan 19)/.test(lineText), 'the Pro status line names the space, the payer and the renew date');
  ok(await statusLine.getByRole('button', { name: 'Manage billing' }).count() === 1, 'the payer gets Manage billing beside the line');

  await p.goto(B + '/app/pro?checkout=cancelled', { waitUntil: 'networkidle' });
  ok(await p.getByText('You have not been charged').count() === 1, 'cancel return says nothing was charged');

  // WCW-D92: founding lifetime is buyable any time (no trial running), and the landing's link opens it picked.
  foundingOn = true;
  homePro = false; // a fresh Free space to buy for
  await p.goto(B + '/app/pro?plan=lifetime', { waitUntil: 'networkidle' });
  const life = p.getByRole('radio', { name: /Lifetime/ });
  await life.waitFor({ timeout: 10000 });
  ok(await life.isChecked(), '?plan=lifetime opens the Pro page with lifetime picked, outside the trial');
  ok(/Continue to payment · (€|\$)99|99\u00a0(€|\$)|1 990 Kč/.test(await p.getByRole('button', { name: /Continue to payment/ }).innerText()), 'the pay button shows the early-bird lifetime price');
  await p.getByRole('button', { name: /Continue to payment/ }).click();
  await p.waitForURL('https://checkout.stripe.com/**', { timeout: 10000 });
  ok(checkoutBodies.length === 2 && checkoutBodies[1].body.plan === 'lifetime', 'lifetime checkout asks the server for the lifetime plan');
  ok(counts.length === 2 && counts.every((c) => c.p_space === HOME && c.p_moment === 'direct'), 'each opened checkout is counted once, as "direct" without a ?from= link (WCW-142)');

  // WCW-142 exit offer: back from a cancelled checkout, once per visit, today's prices only.
  await p.goto(B + `/app/pro?checkout=cancelled&space=${HOME}&from=trial_ending`, { waitUntil: 'networkidle' });
  const exitSheet = p.locator('#pro-exit-offer');
  await exitSheet.waitFor({ timeout: 10000 });
  ok(await exitSheet.getByRole('button', { name: /Pay once · / }).count() === 1 && await exitSheet.getByRole('button', { name: /Monthly · / }).count() === 1, 'cancelled checkout: the exit offer shows lifetime and monthly');
  ok(!/%|off|discount/i.test(await exitSheet.innerText()), 'the exit offer carries no discount');
  await exitSheet.getByRole('button', { name: /Monthly · / }).click();
  await exitSheet.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  ok(await p.getByRole('radio', { name: /Monthly/ }).isChecked(), 'picking monthly in the exit offer selects it');
  await p.getByRole('button', { name: /Continue to payment/ }).click();
  await p.waitForURL('https://checkout.stripe.com/**', { timeout: 10000 });
  ok(checkoutBodies[2].body.plan === 'monthly' && counts[2]?.p_moment === 'exit', 'that checkout is counted under "exit"');

  // Once per visit: the same tab leaves without a second offer.
  await p.goto(B + `/app/pro?from=chip`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Back to Today' }).click();
  await p.waitForURL((u) => new URL(u).pathname.replace(/\/$/, '') === '/app', { timeout: 10000 });
  ok(await p.locator('#pro-exit-offer').count() === 0, 'the exit offer shows once per visit; Back to Today then just leaves');

  // WCW-D117: a failed renewal. Only the payer sees it, on Today and the Pro page, with one Update card button.
  homePro = true;
  homePastDue = true;
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  const problem = p.getByTestId('payment-problem');
  await problem.waitFor({ timeout: 10000 });
  const problemText = await problem.innerText();
  ok(/Your payment for Pro in Home didn’t go through/.test(problemText) && /Update your card by .+ to keep Pro\. Nothing else changes\./.test(problemText), 'Today: the payer sees the failed payment and the date Pro is kept until');
  ok(await problem.count() === 1, 'only the space Pat pays for shows a payment problem (not Book club)');
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  await p.getByTestId('payment-problem').waitFor({ timeout: 10000 });
  ok(true, 'the Pro page shows the same banner');
  await p.getByTestId('payment-problem').getByRole('button', { name: 'Update card' }).click();
  await p.waitForURL('https://billing.stripe.com/**', { timeout: 10000 });
  ok(portalBodies.at(-1)?.flow === 'payment_method_update', 'Update card opens Stripe straight on the card form');
  homePastDue = false;
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.waitForTimeout(500);
  ok(await p.getByTestId('payment-problem').count() === 0, 'once the card goes through the banner is gone');

  // WCW-D120 M2 b: Pat pays for Home and runs a second space; that one is offered as its own Pro.
  climbRun = true;
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  const separate = p.locator('#pro-separate');
  await separate.waitFor({ timeout: 10000 });
  ok(/You already have Pro in Home\. This is a separate Pro for Climbing, at the same price\./.test(await separate.innerText()), 'a second space: the page says it is a separate Pro at the same price');
  ok(await p.locator('#pro-each-space').count() === 1, 'and that each space has its own Pro to cancel on its own');
  await p.getByRole('button', { name: /Continue to payment/ }).click();
  await p.waitForURL('https://checkout.stripe.com/**', { timeout: 10000 });
  ok(checkoutBodies.at(-1).body.space_id === CLIMB, 'checkout asks for the second space, not the one already on Pro');

  // WCW-252: two spaces without Pro. Pro can't move afterwards, so the page asks which one before anybody pays.
  homePro = false;
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  const first = p.getByRole('button', { name: 'Pick a space first' });
  await first.waitFor({ timeout: 10000 });
  ok(await first.isDisabled() && await p.getByRole('button', { name: /Continue to payment/ }).count() === 0, 'two spaces: nothing to pay before one is picked');
  await p.goto(B + `/app/pro?space=${CLIMB}`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /Continue to payment/ }).waitFor({ timeout: 10000 });
  ok(/Everyone in Climbing gets Pro/.test(await p.locator('#checkout-summary').innerText()), 'coming from a space, that one is picked and named');

  // With one of them open in the app, that is the one meant; the summary names it and it can be changed.
  const open = (id) => p.evaluate((x) => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')); d.activeSpaceId = x; localStorage.setItem('wcw-data-v1', JSON.stringify(d)); }, id);
  await open(CLIMB);
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /Continue to payment/ }).waitFor({ timeout: 10000 });
  ok(/Everyone in Climbing gets Pro/.test(await p.locator('#checkout-summary').innerText()) && await p.getByText('Space to upgrade').count() === 1, 'the space open in the app is picked, not the first by name, and the picker is there');
  await open(null);

  // Everything this person runs has Pro: the page is about what they have.
  climbRun = false; homePro = true;
  await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
  await p.getByTestId('pro-status-line').waitFor({ timeout: 10000 });
  ok(await p.locator('#pro-plans').count() === 0 && await p.locator('#checkout-summary').count() === 0 && await p.getByRole('button', { name: 'Manage billing' }).count() === 1, 'nothing left to buy: no plans, one Manage billing');

  ok(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
