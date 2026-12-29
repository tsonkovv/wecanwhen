// The Pro page's first screen (WCW-252): the question first, a real example day, the free week and one
// price, before anybody scrolls. What it promises must hold in every state: signed out, able to try,
// trying, tried, Pro everywhere; the price of today is never guessed while the server is still counting.
// Build as e2e/billing.cjs, with NEXT_PUBLIC_PRO_EXPERIMENT=true. Supabase is answered here, fictional data only.
const { chromium } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const DAY = 864e5;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const cors = { 'access-control-allow-origin': '*' };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const U = '00000000-0000-4000-8000-000000000001', HOME = '10000000-0000-4000-8000-000000000001', CLIMB = '10000000-0000-4000-8000-000000000003', PAT = '00000000-0000-4000-8000-0000000000d1', SAM = '00000000-0000-4000-8000-000000000002';
const FOUNDING = { ends: '2027-03-31', annual_sold: 0, annual_cap: 1000, annual_open: true, lifetime_sold: 0, lifetime_cap: 300, lifetime_open: true, lifetime_early_cap: 100 };

/** Pat runs Home with Sam, who is there by name only without `joined`. As a "member" Pat joined a Home that Sam runs. `st` can be changed while the test runs. */
async function open(b, { signIn = true, two = false, role = 'owner', joined = true, width = 390, height = 664 } = {}) {
  const ctx = await quiet(b, { viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'cs-CZ', timezoneId: 'Europe/Prague', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: { display_name: 'Pat' }, created_at: '2026-12-14T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const st = {
    counting: 0, count: FOUNDING, started: 0, paid: false,
    trial: { space_id: HOME, enabled: true, variant: 'trial', trial_days: 7, paid_pro: false, can_start_trial: role === 'owner', trial: null },
  };
  /** The free week as the server says it: started `ago` days ago. */
  st.tried = (ago) => { const from = Date.now() - ago * DAY; st.trial = { ...st.trial, can_start_trial: false, trial: { started_at: new Date(from).toISOString(), ends_at: new Date(from + 7 * DAY).toISOString(), active: ago < 7 } }; };
  const rows = {
    profiles: { id: U, display_name: 'Pat', currency: 'CZK' },
    spaces: [{ id: HOME, name: 'Home', kind: 'couple', owner_id: role === 'owner' ? U : SAM, created_at: '2026-12-14T10:00:00Z' }],
    space_members: [{ id: PAT, space_id: HOME, user_id: U, display_name: 'Pat', role }, { id: '00000000-0000-4000-8000-0000000000d2', space_id: HOME, user_id: joined ? SAM : null, display_name: 'Sam', role: role === 'owner' ? 'member' : 'owner' }],
    events: [],
  };
  /** A dinner in Home the day after tomorrow. */
  const dinner = new Date(Date.now() + 2 * DAY); dinner.setHours(19, 0, 0, 0);
  st.planned = () => { rows.events = [{ id: '30000000-0000-4000-8000-000000000001', space_id: HOME, title: 'Dinner', starts_at: dinner.toISOString(), ends_at: new Date(+dinner + 2 * 3600e3).toISOString(), all_day: false, note: null, from_poll_id: null }]; };
  st.samJoins = () => { rows.space_members[1].user_id = SAM; };
  // A second space of Pat's own, which comes first by name.
  if (two) {
    rows.spaces.push({ ...rows.spaces[0], id: CLIMB, name: 'Climbing', kind: 'friends' });
    rows.space_members.push({ id: '00000000-0000-4000-8000-0000000000d3', space_id: CLIMB, user_id: U, display_name: 'Pat', role: 'owner' });
  }
  await ctx.route(`${SB}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const u = new URL(r.url()), path = u.pathname;
    if (path === '/auth/v1/user') return json(route, user);
    if (path === '/auth/v1/verify' || path === '/auth/v1/token') return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    if (path === '/auth/v1/otp') return json(route, {});
    if (path.startsWith('/auth/v1/')) return json(route, {}, 404);
    const forSpace = r.method() === 'POST' ? JSON.parse(r.postData() || '{}').p_space : null;
    if (path.endsWith('/rpc/pro_experiment_state')) return json(route, { ...st.trial, space_id: forSpace ?? HOME });
    if (path.endsWith('/rpc/start_space_trial')) { st.started++; st.tried(0); return json(route, { ...st.trial, space_id: forSpace ?? HOME }); }
    if (path.endsWith('/rpc/billing_founding_status')) { if (st.counting) await new Promise((x) => setTimeout(x, st.counting)); return st.count ? json(route, st.count) : json(route, {}, 500); }
    if (path.endsWith('/rpc/space_billing_status')) return json(route, { space_id: HOME, pro: st.paid, member_cap: st.paid ? 8 : 4, seats_used: 2, is_sponsor: st.paid, line: st.paid ? { kind: 'subscription', payer: 'Pat', you_pay: true, ends_at: '2027-12-19T12:00:00Z', renews: true } : null, subscription: null });
    if (path.startsWith('/rest/v1/rpc/')) return json(route, null);
    if (path.startsWith('/rest/v1/')) {
      const table = path.split('/').pop();
      if (r.method() !== 'GET') return json(route, []);
      if (table === 'space_members' && u.searchParams.get('select')?.includes('spaces!inner')) return json(route, rows.spaces.map((x) => ({ role, spaces: { id: x.id, name: x.name, kind: x.kind, archived_at: null } })));
      const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object');
      if (table === 'profiles') return json(route, one ? rows.profiles : [rows.profiles]);
      // Only what was asked for, as the real one does: without it Home passed for Pat’s personal space, and was called "Personal" until the first upload had gone out.
      const asked = [...u.searchParams].filter(([, v]) => /^(eq|in)\./.test(v)).map(([k, v]) => [k, v.replace(/^(eq\.|in\.\()|\)$/g, '').split(',')]);
      const data = rows[table]?.filter((x) => asked.every(([k, v]) => !(k in x) || v.includes(String(x[k]))));
      return json(route, one && table === 'space_members' ? data[0] : data ?? []);
    }
    return json(route, {}, 404);
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await language(p, 'en');
  await p.reload({ waitUntil: 'networkidle' });
  await p.click('button:has-text("Try it without an account")');
  await p.fill('input[autocomplete="given-name"]', 'Pat');
  await p.click('button:has-text("Continue")');
  await p.click('button:has-text("Skip, I’ll send a free-time link instead")');
  await p.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await p.click('button:has-text("Start planning")');
  await p.waitForSelector('h1:has-text("Pat")');
  if (signIn) { await p.goto(B + '/app/you', { waitUntil: 'networkidle' }); await enter(p); await p.waitForSelector('text=Signed in as'); }
  return { ctx, p, st, errors };
}
async function enter(p) {
  await p.click('button:has-text("Sign in with email")');
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@example.com');
  await p.click('button:has-text("Email me a code")');
  await p.fill('input[aria-label="Sign-in code"]', '12345678');
}
const language = (p, l) => p.evaluate((x) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: x })), l);
const text = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
const pro = (p, q = '') => p.goto(B + '/app/pro' + q, { waitUntil: 'load' });
const page = (p) => new URL(p.url()).pathname.replace(/\/$/, '');
/** Above the tab bar without scrolling. */
const inView = (p, l) => l.evaluate((e) => { const r = e.getBoundingClientRect(), bar = document.querySelector('nav.nav')?.getBoundingClientRect().top ?? innerHeight; return scrollY === 0 && r.top >= 0 && r.bottom <= bar; });
const plansAtTop = (p) => p.waitForFunction(() => { const y = document.getElementById('pro-plans').getBoundingClientRect().top; return y > -20 && y < 160; }, null, { timeout: 5000 });

async function firstScreen(b) {
  const { ctx, p, st, errors } = await open(b);
  // The count takes a while: no yearly price is guessed, and what is under the thumb stays where it is.
  st.counting = 1500;
  await pro(p);
  const start = p.getByRole('button', { name: 'Try Pro free for 7 days' });
  await start.waitFor({ timeout: 10000 });
  ok(await p.getByRole('heading', { level: 1 }).innerText() === 'When’s our next evening?', 'the page opens with the question');
  ok(await inView(p, start), 'the free week starts from the first screen, no scrolling');
  ok(!/799|1.190/.test(await text(p.locator('main'))) && await p.getByRole('button', { name: 'Loading…' }).count() === 1, 'while places are counted: no yearly price, neither the right one nor the wrong one');
  const stay = p.getByRole('button', { name: 'Stay on Free' });
  const before = (await stay.boundingBox()).y;
  const line = p.locator('p.pro-price-line, span.pro-price-line');
  await line.waitFor({ timeout: 8000 });
  ok(/799 Kč a year, about 67 Kč a month\. One payment covers everyone/.test(await text(line)), 'then the price of today, said once: ' + await text(line));
  ok(Math.abs((await stay.boundingBox()).y - before) < 1, 'and nothing has moved');
  const all = await text(p.locator('main'));
  ok((all.match(/1 190/g) || []).length === 1 && /Yours stays 799 Kč while you stay subscribed; groups that start later pay 1 190 Kč a year/.test(all), 'the later price is named once, and as what later groups pay');
  ok(/869 Kč less than twelve monthly payments/.test(all) && !/%/.test(all), 'one saving, in money, against twelve monthly payments');
  ok(await p.getByRole('button', { name: 'Continue to payment · 799 Kč' }).isEnabled(), 'the pay button asks for the same price');

  // The day in the picture is said in words for whoever can't see it.
  ok(await p.getByRole('img', { name: /Both are free from 16:00 to 21:00, and 18:00 is marked/ }).count() === 1, 'the example day has a name that says what it shows');
  // The week with its dates: 7 days, a reminder, Free again on the day after.
  const free = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Prague' }).format(new Date(Date.now() + 7 * DAY)).replace(',', '');
  ok(await p.locator('.pm-day').count() === 8 && (await text(p.locator('.pm-legend'))).replace(/,/g, '').includes(`Free again ${free}`), `the free week names its last day: Free again ${free}`);

  await start.click();
  await p.waitForURL('**/app/find-time*', { timeout: 10000 });
  ok(st.started === 1, 'one tap starts it, once, and opens Find time, where the question is answered');

  await pro(p);
  await p.getByText(/^Pro is on in Home until/).waitFor({ timeout: 10000 });
  ok(await start.count() === 0 && await p.locator('.pm-day[data-today]').count() === 1, 'while it runs: until when, and today on the strip; no second free week');
  await p.getByRole('button', { name: 'Keep Pro' }).click();
  await plansAtTop(p);
  ok(true, 'Keep Pro goes to the plans');

  st.tried(9);
  await pro(p);
  const see = p.getByRole('button', { name: 'See the plans' });
  await see.waitFor({ timeout: 10000 });
  ok(await start.count() === 0 && await p.locator('.pm-day').count() === 0, 'afterwards: no free week is offered again');
  await see.click();
  await plansAtTop(p);
  await p.evaluate(() => scrollTo(0, 0));
  await stay.click();
  await p.waitForURL((u) => u.pathname.replace(/\/$/, '') === '/app', { timeout: 10000 });
  ok(true, 'Stay on Free leaves for Today');

  // The count can't be read: say so, keep monthly buyable, and let people ask again.
  st.counting = 0; st.count = null;
  await pro(p);
  const again = p.getByRole('button', { name: 'Try again' });
  await again.waitFor({ timeout: 10000 });
  ok(!/799|1.190/.test(await text(p.locator('main'))) && await p.locator('#withdrawal-request').count() === 0, 'no count: no yearly price, nothing to pay by mistake');
  await p.getByRole('radio', { name: /^Monthly/ }).check({ force: true });
  ok(await p.getByRole('button', { name: 'Continue to payment · 139 Kč' }).isEnabled(), 'monthly needs no count and can be bought');
  await p.getByRole('radio', { name: /^Annual/ }).check({ force: true });
  st.count = { ...FOUNDING, annual_sold: 1000, annual_open: false };
  await again.click();
  await p.getByRole('button', { name: 'Continue to payment · 1 190 Kč' }).waitFor({ timeout: 10000 });
  const sold = await text(p.locator('main'));
  ok(!/799|Founding price/.test(sold) && /about 100 Kč a month/.test(sold), 'asked again; the founding places are gone: 1 190 Kč everywhere');

  // Pro on everything Pat runs: the page is about what Pat has.
  st.paid = true; st.trial = { ...st.trial, paid_pro: true };
  await pro(p);
  await p.getByText('You have Pro').waitFor({ timeout: 10000 });
  ok(await p.getByText('When’s our next evening?').count() === 0 && await stay.count() === 0, 'with Pro: no offer, no "Stay on Free"');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await ctx.close();
}

/** What the founding count says changes while the app is open; a lifetime place is never sold for another price than the button's. */
async function countMoves(b) {
  const { ctx, p, st, errors } = await open(b);
  let paid = 0;
  await ctx.route(`${SB}/functions/v1/billing-checkout`, (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : (paid++, json(route, { error: 'founding_closed', message: 'The founding offer has ended' }, 409))));
  await pro(p, '?plan=lifetime');
  await p.getByRole('button', { name: 'Continue to payment · 1 990 Kč' }).waitFor({ timeout: 10000 });
  const note = await text(p.locator('main'));
  ok(!/Renews automatically/.test(note) && /Payment is handled by Stripe\. The final price/.test(note), 'lifetime: nothing says that it renews');
  // The free week's card is drawn last and asks for the count as well. After the clock has moved it would bring the new
  // price before the tap (seen on a slow machine), and this is about a tap on the old one.
  await p.getByRole('button', { name: 'Try Pro free for 7 days' }).waitFor({ timeout: 10000 });
  // The first 100 are gone two minutes later. Only Date moves: the tab stays open, as on a phone.
  st.count = { ...FOUNDING, lifetime_sold: 100 };
  await p.evaluate(() => { const now = Date.now; Date.now = () => now() + 120000; });
  await p.getByRole('button', { name: 'Continue to payment · 1 990 Kč' }).click();
  await p.getByRole('alert').getByText('The price has just changed. Look at it once more before you pay.').waitFor({ timeout: 10000 });
  ok(paid === 0 && await p.getByRole('button', { name: 'Continue to payment · 2 990 Kč' }).isEnabled(), 'places went while the page was open: the button says the new price first, and nothing was sent to payment');
  // The yearly places go in the second between the count and the server.
  await p.getByRole('radio', { name: /^Annual/ }).check({ force: true });
  st.count = { ...FOUNDING, annual_sold: 1000, annual_open: false };
  await p.getByRole('button', { name: 'Continue to payment · 799 Kč' }).click();
  await p.getByRole('button', { name: 'Continue to payment · 1 190 Kč' }).waitFor({ timeout: 10000 });
  ok(paid === 1 && await p.getByRole('alert').getByText('The price has just changed.').isVisible() && await p.getByText('The founding offer has ended').count() === 0, 'refused by the server: said in our words, and the page counts again');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await ctx.close();
}

/** Back from Stripe before its word has reached us: no free week, no price, no second payment. */
async function justPaid(b) {
  const { ctx, p, st, errors } = await open(b);
  await pro(p, `?checkout=success&space=${HOME}`);
  const thanks = p.getByText('Thanks! Stripe has your payment.');
  await thanks.waitFor({ timeout: 10000 });
  await p.waitForTimeout(1500);
  const all = await text(p.locator('main'));
  ok(await inView(p, thanks) && !/free for 7 days|Continue to payment|799|Choose a plan/.test(all), 'just paid: the page opens with the thanks and sells nothing');
  st.paid = true; st.trial = { ...st.trial, paid_pro: true };
  await p.getByText('Pro is on', { exact: true }).waitFor({ timeout: 15000 });
  ok(await thanks.count() === 0, 'and once Stripe has confirmed: Pro is on, the waiting line is gone');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await ctx.close();
}

/** The other half of a couple: Home is run by somebody else. */
async function member(b) {
  const { ctx, p, st, errors } = await open(b, { role: 'member' });
  await pro(p);
  const who = p.getByText('Pro in Home can be switched on by its owner or an admin.');
  await who.first().waitFor({ timeout: 10000 });
  await p.locator('p.pro-price-line, span.pro-price-line').waitFor({ timeout: 8000 });
  const all = await text(p.locator('main'));
  ok(await inView(p, who.first()) && /799 Kč a year/.test(all) && !/Create a shared space|No shared space to upgrade/.test(all), 'a member: who can switch it on in Home and what it costs; not told to make a second space');
  st.tried(2);
  await pro(p);
  await p.getByText(/^Pro is on in Home until/).waitFor({ timeout: 10000 });
  ok(true, 'a member while the free week runs: Pro is on, and until when');
  // Today: what Pro adds is said, without a button that leads to "its owner can switch it on" (WCW-252).
  st.trial = { ...st.trial, trial: null };
  st.planned();
  await today(p);
  const card = p.locator('.pro-line');
  await card.waitFor({ timeout: 10000 });
  ok(/See everyone in Home on the timeline.*Part of Pro/.test(await text(card)) && await p.locator('main a[href*="/app/pro?"]').count() === 0, 'Today for a member: the timeline is part of Pro, with no button to it');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await ctx.close();
}

const today = async (p) => { await p.goto(B + '/app', { waitUntil: 'networkidle' }); await p.getByText('Dinner').first().waitFor({ timeout: 10000 }); await p.waitForTimeout(600); };

/** Sam is a name that Pat typed (WCW-252): a plan of Pat's own is no first time together, and the free week would run alone. */
async function alone(b) {
  const { ctx, p, st, errors } = await open(b, { joined: false });
  st.planned();
  await today(p);
  ok(await p.getByText('Sam hasn’t joined yet').isVisible() && !/Pro\b/.test(await text(p.locator('main'))), 'nobody has joined: Today asks to invite Sam and says nothing about Pro, with a plan too');
  await pro(p);
  const line = p.getByTestId('trial-alone'), start = p.getByRole('button', { name: 'Try Pro free for 7 days' });
  await start.waitFor({ timeout: 10000 });
  ok(await line.innerText() === 'Sam hasn’t joined yet: the free days start now.' && await inView(p, line) && await inView(p, start), 'the Pro page says that the free days would start without Sam, on the first screen');
  st.samJoins();
  await today(p);
  await p.locator('.pro-line').waitFor({ timeout: 10000 });
  ok(await p.getByRole('link', { name: 'Try Pro', exact: true }).isVisible(), 'Sam has joined: Today offers the free week');
  await pro(p);
  await start.waitFor({ timeout: 10000 });
  ok(await line.count() === 0, 'and the Pro page has nothing to warn about');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await ctx.close();
}

async function signedOut(b) {
  const { ctx, p, errors } = await open(b, { signIn: false });
  await pro(p);
  const go = p.getByRole('link', { name: 'Sign in to try Pro free' });
  await go.waitFor({ timeout: 10000 });
  ok(await inView(p, go) && await p.getByText('Free for 7 days in any shared space. No card.').isVisible(), 'signed out: the free week is on the first screen too');
  await go.click();
  await p.waitForURL('**/app/you*');
  await enter(p);
  await p.waitForFunction(() => location.pathname.replace(/\/$/, '') === '/app/pro', null, { timeout: 15000 });
  await p.getByRole('button', { name: 'Try Pro free for 7 days' }).waitFor({ timeout: 10000 });
  ok(page(p) === '/app/pro', 'signed in: back on the Pro page, one tap from the free week');
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.waitForTimeout(500);
  ok(page(p) === '/app', 'one trip only: Today stays Today');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await ctx.close();
}

/** What runs out of the screen or its own box, or is cut. */
const misfits = (p) => p.evaluate(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > innerWidth) bad.push('page wider than the screen');
  for (const e of document.querySelectorAll('main h1, main h2, main p, main span, main strong, main button, main a, main li')) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > innerWidth + 1 || r.left < -1) && getComputedStyle(e).position !== 'absolute') bad.push('out: ' + e.textContent.slice(0, 30));
    const s = getComputedStyle(e);
    if (r.width > 1 && s.overflowX !== 'visible' && s.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth) bad.push('cut: ' + e.textContent.slice(0, 30));
  }
  return bad;
});

/** 320 px, five languages, letters as wide as they get: nothing runs out of its box or is cut. */
async function small(b) {
  const { ctx, p, st } = await open(b, { joined: false, width: 320, height: 568 });
  const out = await open(b, { width: 320, height: 568, signIn: false });
  const seen = [];
  for (const l of ['en', 'cs', 'pl', 'uk', 'bg']) {
    for (const running of [false, true]) {
      if (running) st.tried(2); else st.trial = { ...st.trial, can_start_trial: true, trial: null };
      await language(p, l);
      await pro(p);
      await p.locator('.pm-day').first().waitFor({ timeout: 10000 });
      await p.locator('p.pro-price-line, span.pro-price-line').waitFor({ timeout: 10000 });
      seen.push(...(await misfits(p)).map((x) => `${l}${running ? ' running' : ''} ${x}`));
    }
    await language(out.p, l);
    await pro(out.p);
    await out.p.locator('main a[href*="/app/you"]').first().waitFor({ timeout: 10000 });
    seen.push(...(await misfits(out.p)).map((x) => `${l} signed out ${x}`));
  }
  ok(!seen.length, `320 px, five languages, before and during the free week and signed out: everything fits ${[...new Set(seen)].slice(0, 8).join(' | ')}`);
  await Promise.all([ctx.close(), out.ctx.close()]);
}

(async () => {
  const b = await chromium.launch(WIDEST);
  await Promise.all([firstScreen(b), signedOut(b)]);
  await Promise.all([countMoves(b), justPaid(b)]);
  await Promise.all([member(b), alone(b)]);
  await small(b);
  // Two spaces: the one open in the app is meant, not the first by name. With all of them open, the page asks
  // before anybody pays, because Pro can't be moved to another space afterwards.
  {
    const { ctx, p, errors } = await open(b, { two: true });
    const show = async (id) => {
      await p.goto(B + '/app', { waitUntil: 'networkidle' });
      await p.evaluate(([open, ids]) => {
        const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
        const here = ids.map(([id, name]) => ({ id, name, kind: 'friends', owner: 'me', createdAt: 1, members: [{ id: 'me', name: 'Pat', account: true }] }));
        localStorage.setItem('wcw-data-v1', JSON.stringify({ ...d, spaces: [...d.spaces.filter((x) => !ids.some(([id]) => id === x.id)), ...here], activeSpaceId: open }));
      }, [id, [[CLIMB, 'Climbing'], [HOME, 'Home']]]);
      await p.goto(B + '/app/pro', { waitUntil: 'networkidle' });
    };
    await show(HOME);
    const sum = p.locator('#checkout-summary');
    await sum.waitFor({ timeout: 10000 });
    ok(/Everyone in Home gets Pro/.test(await sum.innerText()) && await p.getByRole('button', { name: /Continue to payment/ }).isEnabled(), 'two spaces, Home open in the app: Home is picked and named before paying');
    await show(null);
    ok(await p.getByRole('button', { name: 'Pick a space first' }).isDisabled(), 'all spaces open: nothing to pay before one is picked');
    // Home is open, but the free week was picked for Climbing: Find time must open there, not on a space without Pro.
    await show(HOME);
    await p.goto(B + '/app/pro?space=' + CLIMB, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Try Pro free for 7 days' }).click();
    await p.waitForURL('**/app/find-time*', { timeout: 10000 });
    await p.waitForTimeout(500);
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).activeSpaceId) === CLIMB && await p.getByText('Part of Pro', { exact: false }).count() === 0, 'the free week for Climbing opens Find time in Climbing, with Pro on');
    ok(errors.length === 0, 'no script errors with two spaces');
    await ctx.close();
  }

  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
