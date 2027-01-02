// Early-access account sign-in (email code). Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co and any publishable key;
// Supabase Auth is intercepted here, so no real email or project is used.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const AUTH = 'https://e2e-test.supabase.co/auth/v1';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const calls = [];
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email })}.sig`;
  await ctx.route(`${AUTH}/**`, async (route) => {
    const r = route.request();
    const path = new URL(r.url()).pathname.replace('/auth/v1', '');
    calls.push(`${r.method()} ${path} ${r.postData() || ''}`);
    if (path === '/otp') return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    if (path === '/verify') {
      const body = JSON.parse(r.postData());
      if (body.token !== '12345678') return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user }) });
    }
    if (path === '/logout') return route.fulfill({ status: 204, body: '' });
    if (path === '/user') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    return route.fulfill({ status: 404, body: '{}' });
  });

  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.click('button:has-text("Try it without an account")'); // on-device first run (WCW-043: sign-up is the default)
  await p.fill('input[autocomplete="given-name"]', 'Pat');
  await p.click('button:has-text("Continue")');
  await p.click('button:has-text("Skip, I’ll send a free-time link instead")');
  await p.getByRole('radio', { name: 'Just me' }).check({ force: true });
  await p.click('button:has-text("Start planning")');
  await p.waitForSelector('h1:has-text("Pat")');
  await p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  ok(await p.getByRole('textbox', { name: 'Email', exact: true }).count() === 0, 'You shows a sign-in invitation, not the form');
  await p.click('button:has-text("Sign in with email")');
  if (!(await p.locator('#account-h').count())) { // onboarding not finished by the shortcut above
    throw new Error('FAIL: account section not shown on /app/you (onboarding state?)');
  }
  ok(true, 'account section is shown when cloud is configured');
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('not-an-email');
  await p.click('button:has-text("Email me a code")');
  ok(calls.length === 0, 'invalid email is rejected before any network call');
  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('  Pat@Example.com ');
  await p.click('button:has-text("Email me a code")');
  await p.waitForSelector('text=We sent a sign-in code');
  ok(calls.some((c) => c.startsWith('POST /otp') && c.includes('"email":"pat@example.com"')), 'code requested for the normalised email');
  // Looking the code up in the mail app can throw the page out (WCW-252).
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.locator('input[aria-label="Sign-in code"]').isVisible() && await p.getByText('pat@example.com').isVisible(), 'a reload while waiting for the code comes back to the code');
  await p.fill('input[aria-label="Sign-in code"]', '00000000'); // the 8th digit submits: no Sign in tap
  const alert = p.locator('[role=alert]').filter({ hasText: /wrong or has expired/ });
  await alert.waitFor({ timeout: 10000 }).catch(() => {});
  ok(await p.locator('form').getByText(/wrong or has expired/).isVisible(), 'wrong code shows a friendly error next to the code');
  ok(await alert.count() === 1, 'the error is announced once, not twice');
  ok(await p.locator('.code-input[data-invalid] .code-input-box').count() >= 8, 'wrong code: the boxes take the domino fall (WCW-110)');
  ok(await p.locator('.code-input-box').nth(3).getAttribute('data-split') !== null && await p.locator('.code-input-box[data-split]').count() === 1, 'the 8-digit code is grouped 4 + 4');
  await p.fill('input[aria-label="Sign-in code"]', '1234 5678');
  await p.waitForSelector('text=Signed in as');
  ok(await p.isVisible('text=pat@example.com'), 'pasting the right code over a wrong one signs in without a tap');
  const local = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).profile.name);
  ok(local === 'Pat', 'on-device data untouched by sign-in');
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForSelector('text=Signed in as');
  ok(true, 'session survives a reload');
  await p.click('button:has-text("Sign out on this device")');
  await p.waitForSelector('button:has-text("Sign in with email")');
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.getByRole('button', { name: 'Sign in with email' }).isVisible(), 'signed out: no old code is waited for');
  ok(await p.evaluate(() => localStorage.getItem('wcw-auth') === null && !!localStorage.getItem('wcw-data-v1')), 'sign-out clears the session and keeps device data');

  // WCW-242: no account yet and the partner there by name (as after "Keep it" on a free-time link): Today asks to
  // invite, and the sign-in that needs is on the tab it leads to.
  {
    const c2 = await quiet(b, { ...devices['iPhone 13'] });
    const sent = [];
    await c2.route(`${AUTH}/**`, (route) => { sent.push(new URL(route.request().url()).pathname); return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
    const q = await c2.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(B + '/app', { waitUntil: 'networkidle' });
    await q.click('button:has-text("Try it without an account")');
    await q.fill('input[autocomplete="given-name"]', 'Pat');
    await q.click('button:has-text("Continue")');
    await q.click('button:has-text("Skip, I’ll send a free-time link instead")');
    await q.getByRole('radio', { name: 'Couple' }).check({ force: true });
    await q.getByLabel('Your partner’s name').fill('Robin');
    await q.getByRole('button', { name: /^Create/ }).click();
    const card = q.getByTestId('invite-first');
    await card.getByText('Robin hasn’t joined yet').waitFor();
    ok(await card.getByText('This is only on your phone so far. Robin sees it once they join. You sign in with your email first.').isVisible(), 'without an account: Today says who hasn’t joined, and that this is only on this phone (WCW-252)');
    // An iPhone's Home Screen app starts empty, apart from Safari: it waits for the account, also after a time together was found.
    await q.evaluate(() => { const d = new Date(); localStorage.setItem('wcw-install', JSON.stringify({ aha: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, notNow: 0 })); });
    await q.reload({ waitUntil: 'networkidle' });
    await card.waitFor();
    await q.waitForTimeout(2600);
    ok(await q.getByTestId('install-card').count() === 0, 'an iPhone without an account is asked to sign in, not to put an app on it that starts empty');
    await q.evaluate(() => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')); localStorage.setItem('wcw-was', JSON.stringify(d)); localStorage.setItem('wcw-data-v1', JSON.stringify({ ...d, spaces: d.spaces.filter((x) => x.kind === 'personal') })); });
    await q.reload({ waitUntil: 'networkidle' });
    await q.getByTestId('install-card').waitFor({ timeout: 8000 });
    ok(true, 'with nothing of others on the phone the Home Screen is offered as before');
    await q.evaluate(() => { localStorage.setItem('wcw-data-v1', localStorage.getItem('wcw-was')); localStorage.setItem('wcw-install', JSON.stringify({ notNow: 2 })); });
    await q.reload({ waitUntil: 'networkidle' });
    await q.getByTestId('import-prompt').waitFor();
    const order = await q.evaluate(() => !!(document.querySelector('[data-testid=invite-first]').compareDocumentPosition(document.querySelector('[data-testid=import-prompt]')) & Node.DOCUMENT_POSITION_FOLLOWING));
    ok(order, 'and the calendar import that setup promises is still there, below it');
    // Two spaces nobody has joined: closing the first card shows the second one, and Undo brings the first back.
    await q.evaluate(() => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')); d.spaces.push({ id: 'flat', name: 'Flat', kind: 'household', owner: 'me', createdAt: Date.now() + 1000, members: [{ id: 'me', name: 'Pat' }, { id: 'noor', name: 'Noor' }] }); localStorage.setItem('wcw-data-v1', JSON.stringify(d)); });
    await q.reload({ waitUntil: 'networkidle' });
    const open = (name) => q.waitForFunction((n) => { const el = document.querySelector('[data-testid=invite-first]'); if (!el?.textContent.includes(n)) return false; const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }, `${name} hasn’t joined yet`, { timeout: 8000 }).then(() => true, () => false);
    ok(await open('Robin'), 'two spaces nobody has joined: the older one asks first');
    await card.getByRole('button', { name: 'Hide this card' }).click();
    ok(await open('Noor'), 'closed with the X: the other space asks, in full view');
    await q.getByRole('button', { name: 'Undo' }).last().click();
    ok(await open('Robin'), 'and Undo brings the first one back');
    // A poll there: Robin can't open it in the app, so the button is the invite with its own link, and nobody is nudged (WCW-252).
    const poll = (closed) => q.evaluate((closed) => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')), c = d.spaces.find((x) => x.kind === 'couple'); d.polls = [{ id: 'q', spaceId: c.id, question: 'Where to?', createdAt: 1, ...(closed ? { deadline: '2026-01-02' } : {}), options: [{ id: 'a', label: 'Ramen', votes: [] }, { id: 'b', label: 'Pizza', votes: [] }] }]; localStorage.setItem('wcw-data-v1', JSON.stringify(d)); return c.id; }, closed);
    await q.goto(`${B}/app/space?id=${await poll(false)}&tab=polls`, { waitUntil: 'networkidle' });
    await q.getByRole('button', { name: 'Invite to vote' }).waitFor();
    ok(await q.getByRole('button', { name: /Nudge/ }).count() === 0, 'a poll for somebody who hasn’t joined: invite to vote, no nudge into an app they don’t have');
    await poll(true);
    await q.reload({ waitUntil: 'networkidle' });
    await q.getByText('Voting has closed with no votes').waitFor();
    ok(await q.getByText('You can delete it and make a new one.').isVisible() && await q.getByText(/Nudge/).count() === 0, 'closed without a vote: it doesn’t ask to nudge anybody either');
    await q.goto(B + '/app', { waitUntil: 'networkidle' });
    // The small phone, five languages: the invite button is in view, clear of the tab bar.
    await q.evaluate(() => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')), c = d.spaces.find((x) => x.kind === 'couple'), start = Date.now() + 2 * 864e5; d.polls = []; d.events = [{ id: 'e', spaceId: c.id, title: 'Dinner', start, end: start + 72e5, allDay: false }]; localStorage.setItem('wcw-data-v1', JSON.stringify(d)); });
    await q.setViewportSize({ width: 320, height: 640 });
    const speak = async (language) => { await q.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), language); await q.reload({ waitUntil: 'networkidle' }); await card.waitFor(); await q.waitForTimeout(700); };
    const low = [];
    for (const l of ['cs', 'pl', 'uk', 'bg', 'en']) {
      await speak(l);
      const m = await card.evaluate((el) => ({ bottom: [...el.querySelectorAll('a')].pop().getBoundingClientRect().bottom, bar: document.querySelector('.nav').getBoundingClientRect().top }));
      if (m.bottom > m.bar) low.push(`${l} ${JSON.stringify(m)}`);
    }
    ok(!low.length, `320x640, five languages: the invite button is above the tab bar ${low.join(' ')}`);
    await q.setViewportSize(devices['iPhone 13'].viewport);
    await card.getByRole('link', { name: 'Invite', exact: true }).click();
    await q.waitForURL(/tab=people/);
    await q.waitForTimeout(700); // the page change has settled: a click during it scrolls the page by itself
    ok(await q.getByText('Not joined yet').isVisible() && await q.locator('main').getByText('Member', { exact: true }).count() === 0, 'and People says that Robin hasn’t joined, before sign-in too');
    await q.getByRole('button', { name: 'Sign in with email' }).click();
    const email = q.locator('main input[type="email"]');
    await email.waitFor();
    await q.waitForTimeout(700);
    const at = await q.evaluate(() => {
      const f = document.querySelector('main input[type="email"]'), go = f.closest('form').querySelector('button[type="submit"]');
      const nav = document.querySelector('.nav').getBoundingClientRect().top;
      return { typing: document.activeElement === f, clear: [f, go].every((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= nav; }) };
    });
    ok(at.typing && at.clear, `the sign-in opens on that tab, ready to type and clear of the tab bar ${JSON.stringify(at)}`);
    await email.fill('pat@example.com');
    await q.getByRole('button', { name: 'Email me a code' }).click();
    await q.waitForSelector('text=We sent a sign-in code');
    ok(sent.some((x) => x.endsWith('/otp')) && /tab=people/.test(q.url()), 'and the code comes without leaving it');
    await q.goto(B + '/app/you', { waitUntil: 'networkidle' });
    const steps = q.getByTestId('your-setup');
    await steps.waitFor();
    ok(/0 of 4 done/.test(await steps.innerText()), 'You: a typed name is nobody invited yet');
    await c2.close();
  }
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
