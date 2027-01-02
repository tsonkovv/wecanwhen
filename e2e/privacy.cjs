// Account data rights on /app/you (WCW-013): download account data, hand over a
// shared space, delete the account. Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co and any publishable key
// (like e2e/account.cjs). Supabase Auth and REST are intercepted here with
// fictional data; no real project is used.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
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

const U = '00000000-0000-4000-8000-000000000001'; // Pat (signed in)
const J = '00000000-0000-4000-8000-000000000002'; // Jamie (other account)
const HOME = '00000000-0000-4000-8000-0000000000a1';
const PERS = '00000000-0000-4000-8000-0000000000a2';
const M_ME = '00000000-0000-4000-8000-0000000000b1';
const M_J = '00000000-0000-4000-8000-0000000000b2';
const M_ME_P = '00000000-0000-4000-8000-0000000000b3';

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], acceptDownloads: true });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user };
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('wcw-auth', s); } }, JSON.stringify(session));

  // Fictional server state.
  let homeOwner = U;
  let deleteBlocked = true; // mirrors delete_my_account(): refused while Pat owns Home and Jamie has an account
  const rpc = [];
  const rows = () => ({
    profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
    spaces: [
      { id: HOME, name: 'Home', kind: 'household', owner_id: homeOwner, created_at: '2026-12-01T10:00:00Z' },
      { id: PERS, name: 'Personal', kind: 'personal', owner_id: U, created_at: '2026-12-01T10:00:00Z' },
    ],
    space_members: [
      { id: M_ME, space_id: HOME, user_id: U, display_name: 'Pat', role: homeOwner === U ? 'owner' : 'admin' },
      { id: M_J, space_id: HOME, user_id: J, display_name: 'Jamie', role: homeOwner === J ? 'owner' : 'member' },
      { id: M_ME_P, space_id: PERS, user_id: U, display_name: 'Pat', role: 'owner' },
    ],
  });
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: body === undefined ? '' : JSON.stringify(body) });

  await ctx.route(`${SB}/**`, async (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const url = new URL(r.url());
    const path = url.pathname;
    if (path.startsWith('/auth/v1/')) {
      if (path.endsWith('/logout')) return route.fulfill({ status: 204, body: '' });
      if (path.endsWith('/user')) return json(route, user);
      return json(route, {}, 404);
    }
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop();
      rpc.push(fn);
      // Photo of the day (WCW-064): the export adds your photos; none here.
      if (fn === 'export_my_photos') return json(route, { day_photos: [], day_photo_hearts: [], day_photo_reports: [] });
      // WCW-206: Home has a live Pro subscription Pat pays for, so deleting it waits for Pro to end.
      if (fn === 'space_billing_status') {
        const id = JSON.parse(r.postData() || '{}').p_space;
        return json(route, { space_id: id, pro: id === HOME, member_cap: 12, seats_used: 2, is_sponsor: id === HOME, subscription: null, line: id === HOME ? { kind: 'subscription', payer: 'Pat', you_pay: true, ends_at: '2027-01-21T10:00:00Z', renews: true } : null });
      }
      if (fn === 'export_my_data') return json(route, { format: 'wecanwhen-export', version: 1, account: { id: U, email: user.email }, spaces: rows().spaces });
      if (fn === 'transfer_ownership') {
        const body = JSON.parse(r.postData() || '{}');
        if (body.p_space !== HOME || body.p_member !== M_J) return json(route, { code: 'P0001', message: 'Choose someone in this space who has joined with an account' }, 400);
        homeOwner = J; deleteBlocked = false;
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' });
      }
      if (fn === 'delete_my_account') {
        if (deleteBlocked) return json(route, { code: 'P0001', message: 'You own shared spaces that others use: Home. Hand them over or delete them first.' }, 400);
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' });
      }
      return json(route, { message: 'unknown rpc' }, 404);
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.split('/').pop();
      if (r.method() !== 'GET') return json(route, []);
      if (table === 'space_members' && (url.searchParams.get('select') || '').includes('spaces!inner')) {
        return json(route, [{ role: homeOwner === U ? 'owner' : 'admin', spaces: { id: HOME, name: 'Home', kind: 'household', archived_at: null } }]);
      }
      const data = rows()[table];
      if (table === 'profiles') return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? data : [data]);
      return json(route, data ?? []);
    }
    return json(route, {}, 404);
  });

  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await until(async () => (await p.getByRole('button', { name: /Download account data/ }).count()) > 0, 'account data section shown when signed in');
  ok(true, 'account data section is shown when signed in');

  // 1. Download account data
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Download account data/ }).click()]);
  ok(/^wecanwhen-account-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), 'export downloads a dated JSON file');
  const exported = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  ok(exported.format === 'wecanwhen-export' && rpc.includes('export_my_data'), 'export comes from export_my_data()');
  ok(rpc.includes('export_my_photos') && Array.isArray(exported.day_photos) && Array.isArray(exported.day_photo_files), 'export includes your photos (export_my_photos)');

  // 1b. One space (WCW-206): download it; Delete space waits while its Pro subscription runs
  await p.goto(`${B}/app/space?id=${HOME}&tab=people`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /Space settings/ }).click();
  const [sdl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download this space' }).click()]);
  ok(/^wecanwhen-space-home-\d{4}-\d{2}-\d{2}\.json$/.test(sdl.suggestedFilename()), 'Download this space saves a dated JSON file');
  const space = JSON.parse(require('fs').readFileSync(await sdl.path(), 'utf8'));
  ok(space.format === 'wecanwhen-space' && space.space.name === 'Home' && space.space.members.some((m) => m.name === 'Jamie'), 'space file holds that space and its people');
  ok(!JSON.stringify(space).includes('pat@example.com') && !JSON.stringify(space).includes(U), 'space file holds no email or account id');
  await until(async () => (await p.getByText('Cancel Pro before deleting this space').count()) === 1, 'Pro warning shown in Space settings');
  ok(await p.getByRole('button', { name: 'Delete space', exact: true }).isDisabled(), 'Delete space is off while Pro is running');
  if (process.env.SCREENSHOT_DIR) { await p.waitForTimeout(2500); await p.getByText('Cancel Pro before deleting this space').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${process.env.SCREENSHOT_DIR}/space-pro-delete-guard.png` }); }
  await p.goto(B + '/app/you', { waitUntil: 'networkidle' });

  // 2. Delete is blocked until the shared space is handed over
  const handover = p.getByRole('button', { name: /Hand over Home to Jamie/ });
  const del = p.getByRole('button', { name: /Delete my account/ });
  await until(async () => (await handover.count()) === 1, 'hand-over row for Home');
  ok(await del.isDisabled(), 'delete is disabled while owning a space someone else uses');
  await handover.click();
  await p.click('[role=alertdialog] button:has-text("Hand over")');
  await until(async () => (await handover.count()) === 0, 'hand-over row gone after pull');
  ok(rpc.includes('transfer_ownership'), 'hand-over calls transfer_ownership() for Jamie');
  ok(await del.isEnabled(), 'delete is enabled after the hand-over');

  // 3. Delete the account: device cleared, session ended, onboarding again
  await del.click();
  await p.click('[role=alertdialog] button:has-text("Delete account")');
  await until(async () => rpc.includes('delete_my_account'), 'delete_my_account() called');
  await until(async () => p.evaluate(() => localStorage.getItem('wcw-auth') === null), 'session removed');
  const left = await p.evaluate(() => ({ s: JSON.parse(localStorage.getItem('wcw-data-v1') || '{}'), q: localStorage.getItem('wcw-outbox-v1') }));
  ok(!(left.s.spaces || []).length && !left.s.cloud && (left.q === null || left.q === '[]'), 'device data and outbox cleared after deletion');
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
