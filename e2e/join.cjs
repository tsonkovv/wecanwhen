// Invite join in few taps (WCW-042): a fresh phone opens an invite link, types
// name and email on ONE screen, pastes the code (no Sign in tap) and lands in
// the shared space with no further tap. Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co and any publishable key
// (like e2e/account.cjs). Supabase is intercepted with fictional data.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

const U = '00000000-0000-4000-8000-000000000001'; // Robin (the invitee)
const A = '00000000-0000-4000-8000-000000000002'; // Alex (who invited)
const HOME = '00000000-0000-4000-8000-0000000000a1';

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'robin@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;

  let claimed = null;
  let place = 'Mum'; // what Emma typed for the place Robin takes up: claiming it leaves its name as it is
  const calls = [];
  const copies = []; // spaces the phone itself had, uploaded when it signs in
  const rows = () => ({
    profiles: { id: U, display_name: 'Robin', currency: 'EUR' },
    spaces: claimed ? [...copies.map((x) => x.space), { id: HOME, name: 'Couple', kind: 'couple', owner_id: A, created_at: '2026-12-01T10:00:00Z' }] : [],
    space_members: claimed ? [
      ...copies.map((x) => x.member),
      { id: '00000000-0000-4000-8000-0000000000b1', space_id: HOME, user_id: A, display_name: 'Alex', role: 'owner' },
      { id: '00000000-0000-4000-8000-0000000000b2', space_id: HOME, user_id: U, display_name: place, role: 'member' },
    ] : [],
  });
  const cors = { 'access-control-allow-origin': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });

  const backend = async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const path = new URL(r.url()).pathname;
    calls.push(`${r.method()} ${path}`);
    if (path === '/auth/v1/otp') return json(route, {});
    if (path === '/auth/v1/verify') {
      const body = JSON.parse(r.postData());
      if (body.token !== '12345678') return json(route, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403);
      return json(route, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
    }
    if (path === '/auth/v1/user') return json(route, user);
    if (path.startsWith('/auth/v1/')) return json(route, {}, 404);
    if (path === '/rest/v1/rpc/claim_invitation') {
      claimed = JSON.parse(r.postData()).p_token;
      return json(route, HOME);
    }
    if (path === '/rest/v1/rpc/save_space') {
      const x = JSON.parse(r.postData()), id = '00000000-0000-4000-8000-0000000000c1';
      if (!copies.some((c) => c.space.id === x.p_id)) copies.push({ space: { id: x.p_id, name: x.p_name, kind: x.p_kind, owner_id: U, created_at: '2026-12-02T10:00:00Z' }, member: { id, space_id: x.p_id, user_id: U, display_name: 'Robin', role: 'owner' } });
      return json(route, id);
    }
    if (path.startsWith('/rest/v1/rpc/')) return json(route, null);
    if (path.startsWith('/rest/v1/')) {
      const table = path.split('/').pop();
      // Robin's name reaches the places that are Robin's, and this one is only once it is claimed.
      if (claimed && table === 'space_members' && r.method() === 'PATCH' && r.url().includes(`user_id=eq.${U}`)) place = JSON.parse(r.postData()).display_name;
      if (r.method() !== 'GET') return json(route, []);
      const data = rows()[table];
      if (table === 'profiles') return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? data : [data]);
      return json(route, data ?? []);
    }
    return json(route, {}, 404);
  };
  await ctx.route(`${SB}/**`, backend);

  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app/join#t=tok-e2e&n=Home&by=Emma', { waitUntil: 'networkidle' });
  ok(await p.getByRole('heading', { level: 1, name: 'Join “Home”' }).isVisible() && await p.getByText('From Emma').isVisible(), 'the invite names the space and who invited (WCW-102)');
  ok(!p.url().includes('#'), 'token and names leave the address bar');
  ok(await p.getByRole('textbox', { name: /Your name/ }).isVisible() && await p.getByRole('textbox', { name: 'Email', exact: true }).isVisible(), 'name and email on one screen, no onboarding first');

  await p.getByRole('textbox', { name: 'Email', exact: true }).fill('robin@example.com');
  await p.click('button:has-text("Email me a code")');
  ok(await p.locator('form').getByText('Add your name so they know it’s you.').isVisible() && !calls.some((c) => c.includes('/otp')), 'a missing name is asked for before any email is sent');

  await p.getByRole('textbox', { name: /Your name/ }).fill('Robin');
  await p.click('button:has-text("Email me a code")');
  await p.waitForSelector('text=We sent a sign-in code');
  // Looking the code up in the mail app can throw the page out (WCW-252).
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.locator('input[aria-label="Sign-in code"]').isVisible() && await p.getByText('robin@example.com').isVisible(), 'a reload while waiting for the code comes back to the code');
  await p.fill('input[aria-label="Sign-in code"]', '1234 5678');
  await p.waitForURL('**/app/space?id=*', { timeout: 20000 });
  ok(await p.evaluate(() => sessionStorage.getItem('wcw-code-sent')) === null, 'and nothing of it is left once signed in');
  ok(claimed === 'tok-e2e', 'pasting the code signs in and claims the invite with no further tap');
  ok(new URL(p.url()).searchParams.get('id') === HOME, 'lands in the shared space');
  ok(place === 'Robin', `the name typed goes to the place after the claim, so the others don’t keep reading what Emma typed (WCW-275; it says ${place})`);
  const profile = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).profile);
  ok(profile.name === 'Robin', 'the name typed with the email is kept');
  // T-056 step 3: the space greets the person who joined, naming who invited them.
  await p.getByText('You’re in Couple with Emma').last().waitFor({ timeout: 5000 });
  ok(true, 'the space welcomes them by name of who invited (T-056)');
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(600);
  ok(await p.getByText('You’re in Couple').count() === 0, 'the welcome plays once, not on reload');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));

  // The inviter (Alex) gets a moment when someone accepts: first look records, a new member announces.
  {
    const c2 = await quiet(b, { ...devices['iPhone 13'] });
    const userA = { ...user, id: A, email: 'alex@example.com' };
    const jwtA = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: A, role: 'authenticated', exp, email: userA.email })}.sig`;
    let robinIn = false;
    const rowsA = () => ({
      profiles: { id: A, display_name: 'Alex', currency: 'EUR' },
      spaces: [{ id: HOME, name: 'Couple', kind: 'couple', owner_id: A, created_at: '2026-12-01T10:00:00Z' }],
      space_members: [
        { id: '00000000-0000-4000-8000-0000000000b1', space_id: HOME, user_id: A, display_name: 'Alex', role: 'owner' },
        // Alex typed Robin's name at sign-up: in the list from the start, joined only once there is an account behind it.
        { id: '00000000-0000-4000-8000-0000000000b2', space_id: HOME, user_id: robinIn ? U : null, display_name: 'Robin', role: 'member' },
      ],
    });
    await c2.route(`${SB}/**`, async (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const path = new URL(r.url()).pathname;
      if (path === '/auth/v1/otp') return json(route, {});
      if (path === '/auth/v1/verify') return json(route, { access_token: jwtA, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r2', user: userA });
      if (path === '/auth/v1/user') return json(route, userA);
      if (path.startsWith('/auth/v1/')) return json(route, {}, 404);
      if (path.startsWith('/rest/v1/rpc/')) return json(route, null);
      if (path.startsWith('/rest/v1/')) {
        const table = path.split('/').pop();
        if (r.method() !== 'GET') return json(route, []);
        const data = rowsA()[table];
        if (table === 'profiles') return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? data : [data]);
        return json(route, data ?? []);
      }
      return json(route, {}, 404);
    });
    const q = await c2.newPage();
    const errs = [];
    q.on('pageerror', (e) => errs.push(e.message));
    await q.goto(B + '/app?mode=signin', { waitUntil: 'networkidle' });
    await q.getByRole('textbox', { name: 'Email', exact: true }).fill('alex@example.com');
    await q.click('button:has-text("Email me a code")');
    await q.fill('input[aria-label="Sign-in code"]', '1234 5678');
    await q.waitForSelector('.nav', { timeout: 20000 });
    await q.waitForTimeout(800);
    ok(await q.getByText(/joined Couple/).count() === 0, 'the inviter sees nothing on a first look');
    // WCW-242: a typed name used to take the invite card away, so nothing on Today asked to send the link.
    const invite = q.getByTestId('invite-first');
    ok(await invite.getByText('Robin hasn’t joined yet').isVisible() && await invite.getByText('Only you see this so far. Robin sees it once they join.').isVisible(), 'Today asks to invite while Robin is there by name only');
    await invite.getByRole('button', { name: 'Invite', exact: true }).click();
    const sheet = q.getByRole('dialog', { name: 'Invite Robin' });
    await sheet.getByRole('heading', { name: 'Join “Couple”' }).waitFor();
    ok(await sheet.getByText('For Robin').isVisible(), 'and opens Robin’s invitation right there (WCW-257)');
    await q.goto(B + '/app', { waitUntil: 'networkidle' });
    robinIn = true;
    await q.reload({ waitUntil: 'networkidle' });
    await q.getByText('Robin joined Couple').last().waitFor({ timeout: 8000 });
    ok(true, 'the inviter gets "Robin joined Couple" once Robin is in');
    await invite.waitFor({ state: 'detached', timeout: 8000 });
    ok(true, 'and the invite card is gone');
    await q.reload({ waitUntil: 'networkidle' });
    await q.waitForTimeout(800);
    ok(await q.getByText(/joined Couple/).count() === 0, 'and only once');
    ok(errs.length === 0, 'no page errors for the inviter: ' + JSON.stringify(errs));
  }

  // WCW-252: Robin had kept the evenings from Alex's free-time link first. Today showed that copy after joining, and
  // what was planned there never reached Alex.
  {
    claimed = null;
    const c3 = await quiet(b, { ...devices['iPhone 13'] });
    await c3.route(`${SB}/**`, backend);
    const link = `${B}/t#2${b64([new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), 'w', [['Alex', '4444444', '1'], ['Robin', '4444444', '1']], ['Dinner']])}`;
    const q = await c3.newPage();
    await c3.addInitScript(() => localStorage.setItem('wcw-together-name', 'Robin'));
    await q.goto(link);
    await q.getByRole('button', { name: 'Keep it in WeCanWhen' }).click();
    await q.waitForURL(/\/app\/find-time/);
    const active = () => q.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); return s.spaces.find((x) => x.id === s.activeSpaceId)?.name; });
    ok(await active() === 'Robin & Alex', 'kept from the link first');
    await q.goto(B + '/app/join#t=tok-two&n=Couple&by=Alex', { waitUntil: 'networkidle' });
    ok(await q.getByRole('textbox', { name: /Your name/ }).inputValue() === 'Robin', 'the invite knows the name given on the link');
    await q.getByRole('textbox', { name: 'Email', exact: true }).fill('robin@example.com');
    await q.click('button:has-text("Email me a code")');
    await q.fill('input[aria-label="Sign-in code"]', '1234 5678');
    await q.waitForURL('**/app/space?id=*', { timeout: 20000 });
    await q.locator('.nav').getByRole('link', { name: 'Today' }).click();
    await q.waitForURL(/\/app\/?$/);
    await q.waitForTimeout(600);
    ok(await active() === 'Couple' && copies.length === 1, `Today shows the space Robin joined, not the copy (${await active()}; ${copies.length})`);
    const pressed = await q.locator('button[aria-pressed=true]').allInnerTexts();
    ok(pressed.some((x) => /Couple/.test(x)), `and says so at the top (${pressed.join(' | ')})`);
    if (process.env.SCREENSHOT_DIR) await q.screenshot({ path: `${process.env.SCREENSHOT_DIR}/join-after-link.png` });
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
