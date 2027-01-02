// Sign-up first (WCW-043): the landing leads to "Create your free account",
// first run asks name + email, the emailed code confirms the email, then the
// first shared space; a friend's link opens as a guest; on-device use is still
// one tap away. Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co and any publishable key
// (like e2e/account.cjs). Supabase is intercepted with fictional data.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

const U = '00000000-0000-4000-8000-000000000001'; // Pat, new account
const PERSONAL = '00000000-0000-4000-8000-0000000000c1';

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: { display_name: 'Pat' }, created_at: '2026-12-14T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;

  let otpBody = null;
  let created = null;
  const calls = [];
  const rows = () => ({
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [
      { id: PERSONAL, name: 'Personal', kind: 'personal', owner_id: U, created_at: '2026-12-14T10:00:00Z' },
      ...(created ? [{ id: created.p_id, name: created.p_name, kind: created.p_kind, owner_id: U, created_at: '2026-12-14T10:01:00Z' }] : []),
    ],
    space_members: [
      { id: '00000000-0000-4000-8000-0000000000d1', space_id: PERSONAL, user_id: U, display_name: 'Pat', role: 'owner' },
      ...(created ? [{ id: '00000000-0000-4000-8000-0000000000d2', space_id: created.p_id, user_id: U, display_name: 'Pat', role: 'owner' }] : []),
    ],
  });
  const cors = { 'access-control-allow-origin': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });

  let otpFails = false;
  const supabase = async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const path = new URL(r.url()).pathname;
    calls.push(`${r.method()} ${path}`);
    if (path === '/auth/v1/otp' && otpFails) return json(route, { msg: 'boom' }, 500);
    if (path === '/auth/v1/otp') { otpBody = JSON.parse(r.postData()); return json(route, {}); }
    if (path === '/auth/v1/verify') {
      const body = JSON.parse(r.postData());
      if (body.token !== '12345678') return json(route, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403);
      return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    }
    if (path === '/auth/v1/user') return json(route, user);
    if (path.startsWith('/auth/v1/')) return json(route, {}, 404);
    if (path === '/rest/v1/rpc/save_space') { created = JSON.parse(r.postData()); return json(route, rows().space_members[1].id); }
    if (path.startsWith('/rest/v1/rpc/')) return json(route, null);
    if (path.startsWith('/rest/v1/')) {
      const table = path.split('/').pop();
      if (r.method() !== 'GET') return json(route, []);
      const data = rows()[table];
      const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object');
      if (table === 'profiles') return json(route, one ? data : [data]);
      if (one && table === 'space_members') {
        const sid = new URL(r.url()).searchParams.get('space_id')?.replace(/^eq\./, '');
        return json(route, data.find((m) => m.space_id === sid && m.user_id === U) ?? null);
      }
      return json(route, data ?? []);
    }
    return json(route, {}, 404);
  };
  await ctx.route(`${SB}/**`, supabase);

  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  // Landing (site brief 2026-12-19): the no-sign-up link first, sign-up second, no demo.
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  const link = p.locator('.lp-hero .lp-btn').first();
  ok((await link.textContent()).includes('Make my free-time link') && /^\/t(\?ab=(demo|control))?$/.test(await link.getAttribute('href')), 'hero leads with "Make my free-time link" to /t');
  ok(await link.isVisible() && (await link.boundingBox()).y + 56 <= 844, 'that button is on the first phone screen, no scrolling');
  // One main button (WCW-185); Sign in is the top bar on the first screen and a small line under the last button (WCW-D135); sign-up is Free in Pricing.
  ok(await p.locator('.lp-hero .lp-btn').count() === 1, 'one main button in the hero');
  const signin = p.locator('.lp-final .lp-account-line a');
  ok((await signin.textContent()).trim() === 'Sign in' && (await signin.getAttribute('href')) === '/app?mode=signin', 'small "Already have an account? Sign in" line under the last button');
  const cta = p.locator('#pricing .lp-plan a:has-text("Start free")');
  ok((await cta.getAttribute('href')) === '/app', 'sign-up is "Start free" on the Free plan');
  ok(await p.getByText('Try the demo').count() === 0, 'no "Try the demo" on the landing');
  ok((await p.locator('.lp-top').getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')) === '/app?mode=signin', 'the top bar is Sign in, not a second Sign up');
  ok(await p.locator('.lp-top').getByRole('link', { name: 'Sign up' }).count() === 0, 'one sign-up on the first screen');
  ok(await p.locator('.lp-hero .lp-get').count() === 0, 'no install prompt in the hero (it comes after the first link)');

  // First run: sign-up is the focus.
  await cta.click();
  await p.waitForURL('**/app');
  await p.getByRole('heading', { name: 'Create your free account' }).waitFor();
  ok(await p.getByRole('textbox', { name: 'First name', exact: true }).isVisible() && await p.getByRole('textbox', { name: 'Email', exact: true }).isVisible(), 'name and email on the first screen');
  ok(await p.getByText(/demo data/i).count() === 0, 'no demo button on first run');

  ok(await p.getByText('We’ll email you a code. No password. Free forever, no card.').isVisible(), 'says how it works: a code, no password, free, no card');
  ok(await p.getByText('Step 1 of 4').first().isVisible(), 'step 1 of 4, shown in words');
  const guest = p.getByRole('button', { name: 'Try it without an account' });
  ok(await guest.isVisible(), 'the no-account way is a button in the card, not small print');
  const size = p.viewportSize();
  await p.setViewportSize({ width: 390, height: 809 });
  const [make, without, friend] = [await p.getByRole('button', { name: 'Create account' }).boundingBox(), await guest.boundingBox(), await p.getByText('Open a friend’s link').first().boundingBox()];
  ok(make.y < without.y && without.y + without.height <= 809 && without.y < friend.y, `and it stands right under "Create account", on the first screen (WCW-252; ends at ${Math.round(without.y + without.height)} of 809)`);
  await p.setViewportSize(size);
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@');
  await p.click('button:has-text("Create account")');
  ok(await p.getByText('Add your first name so your people know it’s you.').first().isVisible() && await p.getByText('Enter a valid email address.').first().isVisible() && !otpBody, 'name and email are checked together before any email is sent');
  ok(await p.waitForFunction(() => document.activeElement?.getAttribute('autocomplete') === 'given-name', null, { timeout: 2000 }).then(() => true, () => false), 'the first field to fix gets the cursor');
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@example.com');

  await p.getByRole('textbox', { name: 'First name', exact: true }).fill('Pat');
  await p.click('button:has-text("Create account")');
  await p.getByRole('heading', { name: 'Check your email' }).waitFor();
  ok(otpBody?.email === 'pat@example.com' && otpBody?.data?.display_name === 'Pat', 'code requested with the name for the new account');
  ok(await p.getByRole('progressbar', { name: 'Step 2 of 4' }).count() === 1 && await p.getByText('Step 2 of 4').first().isVisible(), 'progress shows step 2 of 4');

  // Live codes are 8 digits: 6 typed digits must not submit a half code (bug seen 2026-12-15).
  await p.fill('input[aria-label="Sign-in code"]', '123456');
  await p.waitForTimeout(800);
  ok(await p.getByRole('heading', { name: 'Check your email' }).isVisible() && await p.getByText(/wrong or has expired/).count() === 0, 'six of eight digits do not submit the code');
  await p.fill('input[aria-label="Sign-in code"]', '1234 5678');
  // After the code: the first-run questions (WCW-061) without the name, which the account already has.
  await p.getByRole('heading', { name: 'When do you work, Pat?' }).waitFor({ timeout: 20000 });
  ok(await p.locator('ol[aria-label="Setup progress"] > li').count() === 4 && await p.getByLabel('What should we call you?').count() === 0, 'after the code: the same 4 steps go on (Work is 3), name not asked again');
  await p.click('button:has-text("Skip, I’ll send a free-time link instead")');
  await p.getByRole('heading', { name: 'Who is it for?' }).waitFor();
  await p.getByRole('radio', { name: 'Couple' }).check({ force: true });
  ok(await p.getByText('They join from an invite link you send next').isVisible(), 'the partner field says they join from an invite link');
  await p.getByLabel('Your partner').fill('Robin');
  await p.getByRole('button', { name: /^Create/ }).click();
  await p.getByRole('navigation', { name: 'Main' }).waitFor({ timeout: 20000 });
  for (let i = 0; i < 40 && !created; i++) await p.waitForTimeout(250);
  ok(created?.p_kind === 'couple', 'the couple space is created in the account');
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
  ok(st.profile.onboarded && st.profile.name === 'Pat' && st.spaces.some((s) => s.kind === 'couple'), 'signed up, named, in the planner with the new space');
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.getByRole('navigation', { name: 'Main' }).isVisible(), 'the space step is not shown again');

  // WCW-208: "send a new code" waits the minute the server makes people wait, then works.
  // The signed-in window is closed first: with a change still on its way at the reload it saves once more
  // about two seconds later (WCW-233), and that put its planner back on the phone cleared here.
  await p.close();
  const w = await ctx.newPage();
  w.on('pageerror', (e) => errors.push(e.message));
  await w.clock.install();
  await w.goto(B + '/', { waitUntil: 'networkidle' });
  await w.evaluate(() => localStorage.clear());
  await w.goto(B + '/app?mode=signin', { waitUntil: 'networkidle' });
  await w.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@example.com');
  await w.click('button:has-text("Email me a code")');
  const resend = w.getByRole('button', { name: /^send a new code/ });
  await resend.waitFor();
  ok(/^send a new code in \d+ s$/.test(await resend.textContent()) && await resend.isDisabled(), 'a new code can be asked for only after a countdown');
  const otps = () => calls.filter((c) => c === 'POST /auth/v1/otp').length;
  const before = otps();
  await w.clock.runFor(61_000);
  await w.getByRole('button', { name: 'send a new code', exact: true }).click();
  await w.getByRole('button', { name: /^send a new code in \d+ s$/ }).waitFor();
  ok(otps() === before + 1, 'after the minute it sends one new code and waits again');
  await w.close();

  // A friend's link, as a guest, on a fresh phone.
  const g = await (await quiet(b, { ...devices['iPhone 13'] })).newPage();
  g.on('pageerror', (e) => errors.push(e.message));
  await g.goto(B + '/app', { waitUntil: 'networkidle' });
  await g.click('button:has-text("Open a friend’s link")');
  await g.getByRole('textbox', { name: 'Paste the link they sent you' }).fill('https://evil.example/t#abc');
  await g.click('button:has-text("Open link")');
  ok(await g.getByText('That isn’t a WeCanWhen link.').first().isVisible() && g.url().endsWith('/app'), 'other sites are refused');
  await g.getByRole('textbox', { name: 'Paste the link they sent you' }).fill('Are you free? https://wecanwhen.app/t#e2e-code');
  await g.click('button:has-text("Open link")');
  await g.waitForURL((u) => u.pathname === '/t' && u.hash === '#e2e-code');
  ok(true, 'a Free Together link opens on this site as a guest');

  // On-device use is still there, one quiet tap away.
  const l = await (await quiet(b, { ...devices['iPhone 13'] })).newPage();
  await l.goto(B + '/app', { waitUntil: 'networkidle' });
  await l.click('button:has-text("Try it without an account")');
  await l.getByLabel('What should we call you?').fill('Sam');
  await l.getByRole('button', { name: 'Continue' }).click();
  await l.click('button:has-text("Skip, I’ll send a free-time link instead")');
  await l.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await l.click('button:has-text("Start planning")');
  await l.waitForSelector('h1:has-text("Sam")');
  ok(true, 'on-device setup still works without an account');

  // Sign in link opens the sign-in form.
  await g.goto(B + '/app?mode=signin', { waitUntil: 'networkidle' });
  ok(await g.getByRole('heading', { name: 'Welcome back' }).isVisible(), '"Sign in" opens sign-in');

  // Opened from the Home Screen (WCW-131): iPhone gives it its own storage, so sign-in comes
  // first, never a second sign-up; creating an account stays one tap away.
  const hs = await quiet(b, { ...devices['iPhone 13'] });
  await hs.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
  const h = await hs.newPage();
  h.on('pageerror', (e) => errors.push(e.message));
  await h.goto(B + '/app?source=pwa', { waitUntil: 'networkidle' });
  ok(await h.getByRole('heading', { name: 'Sign in or start here' }).isVisible() && await h.getByText('Signed up already? Use the same email.').count() === 1, 'Home Screen app opens on sign-in');
  ok(await h.getByRole('textbox', { name: 'First name' }).count() === 0, 'no sign-up form on the Home Screen app');
  await h.getByRole('button', { name: 'Create a free account' }).click();
  ok(await h.getByRole('heading', { name: 'Create your free account' }).isVisible(), 'new person on the Home Screen app: sign-up is one tap away');

  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));

  // WCW-117: the two account steps land like the setup steps (e2e/setup-payoff.cjs): one done
  // moment each, none for a failed email, a wrong code or going back; reduced motion draws none.
  const missed = [];
  const check = (c, m) => { if (c) console.log('✓', m); else { missed.push(m); console.log('✗', m); } };
  for (const reduced of [false, true]) {
    const tag = reduced ? '[reduced] ' : '';
    created = null;
    const c = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await c.route(`${SB}/**`, supabase);
    // Every moment is noted as it is added, with where it was put, so none slips by between two looks.
    await c.addInitScript(() => {
      window.__moments = [];
      new MutationObserver((all) => all.forEach((x) => x.addedNodes.forEach((n) => {
        if (n.classList?.contains('moment-done')) window.__moments.push(n.style.transform.match(/-?\d+/g).map(Number));
      }))).observe(document, { subtree: true, childList: true });
    });
    const s = await c.newPage();
    s.on('pageerror', (e) => errors.push(e.message));
    // Two frames on, anything a step was going to draw is there.
    const played = () => s.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(window.__moments)))));
    const landsOn = async (count, target, fill, what) => {
      if (reduced) return check((await played()).length === 0, `${tag}${what}: no drawn moment`);
      await s.waitForFunction((n) => window.__moments.length >= n, count, { timeout: 1500 }).catch(() => {});
      const all = await played();
      const r = await target.boundingBox();
      const at = all[count - 1];
      check(all.length === count && Math.abs(at[0] - (r.x + r.width * fill)) < 4 && Math.abs(at[1] - (r.y + r.height / 2)) < 4, what);
    };
    let seen = 0; // what had played before the thing that must stay quiet
    const quietly = async (what) => check((await played()).length === seen, `${tag}${what} plays nothing`);

    await s.goto(B + '/app', { waitUntil: 'networkidle' });
    await s.getByRole('textbox', { name: 'First name', exact: true }).fill('Pat');
    await s.getByRole('textbox', { name: 'Email', exact: true }).fill('pat@example.com');
    otpFails = true;
    await s.click('button:has-text("Create account")');
    await s.getByText('Something went wrong. Check your connection').first().waitFor();
    await quietly('a failed email');
    otpFails = false;
    await s.click('button:has-text("Create account")');
    await s.getByRole('heading', { name: 'Check your email' }).waitFor();
    // Half way along the bar is where the fill of step 2 of 4 ends.
    await landsOn(1, s.getByRole('progressbar', { name: 'Step 2 of 4' }), 0.5, 'finishing "Email" plays the done moment where the bar got to');
    seen = (await played()).length;
    await s.fill('input[aria-label="Sign-in code"]', '87654321');
    await s.getByText(/wrong or has expired/).first().waitFor();
    await quietly('a wrong code');
    await s.getByRole('button', { name: 'Change email' }).click();
    await s.getByRole('heading', { name: 'Create your free account' }).waitFor();
    await quietly('going back');
    await s.click('button:has-text("Create account")');
    await s.getByRole('heading', { name: 'Check your email' }).waitFor();
    await landsOn(2, s.getByRole('progressbar', { name: 'Step 2 of 4' }), 0.5, '"Email" done again lands again');
    await s.fill('input[aria-label="Sign-in code"]', '12345678');
    await s.getByRole('heading', { name: 'When do you work, Pat?' }).waitFor({ timeout: 20000 });
    // Four steps on a phone are drawn as bars without numbers: the moment lands on the step's bar.
    const mark = (i) => s.locator('ol[aria-label="Setup progress"] > li').nth(i).locator('.astryx-step-indicator, .astryx-step-bar').first();
    await landsOn(3, mark(1), 0.5, 'finishing "Code" plays the done moment on its step');
    await s.click('button:has-text("Skip, I’ll send a free-time link instead")');
    await s.getByRole('heading', { name: 'Who is it for?' }).waitFor();
    await landsOn(4, mark(2), 0.5, 'and "Work" after it, the same way');
    await c.close();
  }
  check(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  ok(missed.length === 0, missed.length ? 'the account steps: ' + missed.join('; ') : 'both account steps land');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
