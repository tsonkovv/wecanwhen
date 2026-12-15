// Multi-device sync + invite e2e against a REAL Supabase project (WCW-009).
// Needs: a build made with the project's NEXT_PUBLIC_SUPABASE_URL / _PUBLISHABLE_KEY,
// served with clean URLs, and two fictional password test users:
//   BASE_URL=… SB_URL=… SB_KEY=… E2E_A=… E2E_B=… E2E_PASSWORD=… node e2e/sync.cjs
// Sessions are injected (no email codes in CI). Delete the test users afterwards.
// Without a live project: `npm run e2e:sync:local` runs it against a local Supabase stack (Docker).
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const B = process.env.BASE_URL || 'http://localhost:3100';
const { SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  const t = Date.now();
  for (;;) {
    try { if (await fn()) return; } catch {}
    if (Date.now() - t > ms) throw new Error('FAIL (timeout): ' + what);
    await new Promise((r) => setTimeout(r, 400));
  }
};

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password: E2E_PASSWORD });
  if (error) throw error;
  return { c, session: data.session };
}

const pages = [];
async function device(b, session, errors) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], ignoreHTTPSErrors: !!(process.env.HTTPS_PROXY || process.env.https_proxy) });
  if (session) await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(session));
  const p = await ctx.newPage();
  pages.push(p);
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p };
}

(async () => {
  // Behind an HTTPS proxy (CI sandboxes): route the browser through it, keep localhost direct.
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const errors = [];
  const alex = await login(E2E_A);
  const sam = await login(E2E_B);

  // Device A: used locally first, then signs in -> local data is imported into the account.
  const A = await device(b, null, errors);
  await A.p.goto(B + '/app', { waitUntil: 'networkidle' });
  await A.p.click('button:has-text("Use it on this device without an account")'); // on-device first run (WCW-043: sign-up is the default)
  await A.p.fill('input[autocomplete="given-name"]', 'Alex');
  await A.p.getByRole('button', { name: 'Prefer not to say' }).click();
  await A.p.getByRole('button', { name: 'Continue' }).click();
  await A.p.getByRole('button', { name: 'Skip this one' }).click();
  await A.p.getByRole('radio', { name: 'Couple' }).check({ force: true });
  await A.p.fill('input[placeholder="Partner’s name"]', 'Robin');
  await A.p.getByRole('button', { name: /^Create/ }).click();
  await A.p.getByRole('navigation', { name: 'Main' }).waitFor();
  await A.p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spaces' }).click();
  await A.p.getByRole('link', { name: /Couple/ }).first().click();
  await A.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).fill('2 oat milk, bread');
  await A.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).press('Enter');
  ok(await A.p.locator('text=oat milk').count() > 0, 'device A works offline-first before sign-in');
  await A.ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(alex.session));
  await A.p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await until(async () => (await A.p.getByRole('status').allTextContents()).some((t) => t.trim().startsWith('Synced')), 'device A reports Synced');
  ok(true, 'device A signed in and synced');

  const { data: spaces } = await alex.c.from('spaces').select('id, name, kind');
  const couple = spaces.find((s) => s.kind === 'couple');
  ok(couple && spaces.filter((s) => s.kind === 'personal').length === 1, 'import: one personal space (merged) + the couple space in the account');
  const { data: items } = await alex.c.from('shopping_items').select('title, qty').eq('space_id', couple.id);
  ok(items.length === 2 && items.some((i) => i.title === 'oat milk' && i.qty === '2'), 'import: shopping items uploaded with quantities');
  const { data: people } = await alex.c.from('space_members').select('display_name, user_id').eq('space_id', couple.id);
  ok(people.some((m) => m.display_name === 'Robin' && !m.user_id), 'import: named person uploaded as a placeholder member');

  // Device B: same account, fresh phone -> no onboarding, data appears.
  const A2 = await device(b, alex.session, errors);
  await A2.p.goto(B + '/app', { waitUntil: 'networkidle' });
  await until(async () => (await A2.p.locator('nav >> text=Spaces').count()) > 0, 'second device skips onboarding');
  await A2.p.goto(B + `/app/space?id=${couple.id}`, { waitUntil: 'networkidle' });
  await until(async () => (await A2.p.locator('text=oat milk').count()) > 0, 'second device shows synced shopping');
  ok(true, 'second device of the same account sees the data without onboarding');

  // Change on B shows up on A without reload (realtime) or on focus.
  await A2.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).fill('coffee beans');
  await A2.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).press('Enter');
  await A.p.goto(B + `/app/space?id=${couple.id}`, { waitUntil: 'networkidle' });
  await until(async () => (await A.p.locator('text=coffee beans').count()) > 0, 'device A receives device B change');
  ok(true, 'change on one device reaches the other');

  // Invite: Alex invites Robin's placeholder; Sam opens the link and takes it over.
  await A.p.getByRole('button', { name: /^People/ }).click();
  await A.p.click('li:has-text("Robin") button:has-text("Invite")');
  await until(async () => (await A.p.getByRole('textbox', { name: 'Invite link', exact: true }).inputValue()).includes('/app/join#t='), 'invite link created');
  const link = await A.p.getByRole('textbox', { name: 'Invite link', exact: true }).inputValue();
  ok(true, 'owner created a one-time invite link (token in URL fragment)');
  const S = await device(b, sam.session, errors);
  await S.p.goto(link.replace(/^https?:\/\/[^/]+/, B), { waitUntil: 'networkidle' });
  await until(async () => (await S.p.locator('button:has-text("Join space")').count()) > 0, 'join page ready');
  await S.p.fill('input[autocomplete="given-name"]', 'Robin');
  await S.p.click('button:has-text("Join space")');
  await S.p.waitForURL('**/app/space?id=*');
  await until(async () => (await S.p.locator('text=coffee beans').count()) > 0, 'invitee sees shared shopping');
  ok(true, 'invitee joined on their own phone and sees the shared space');
  const { data: robin } = await alex.c.from('space_members').select('user_id').eq('space_id', couple.id).eq('display_name', 'Robin');
  ok(robin.length === 1 && robin[0].user_id, 'invite claimed the existing placeholder (no duplicate person)');
  const { data: alexPersonalSeenBySam } = await sam.c.from('tasks').select('id').eq('space_id', spaces.find((s) => s.kind === 'personal').id);
  ok(alexPersonalSeenBySam.length === 0, "invitee cannot read the owner's personal space");
  const reuse = await sam.c.rpc('claim_invitation', { p_token: decodeURIComponent(link.split('#t=')[1]) });
  ok(!!reuse.error, 'invite link is single-use');

  // Invitee adds a task; owner sees it.
  await S.p.getByRole('button', { name: /^Tasks/ }).click();
  await S.p.getByRole('textbox', { name: 'Add task', exact: true }).fill('Book train');
  await S.p.getByRole('textbox', { name: 'Add task', exact: true }).press('Enter');
  await A.p.getByRole('button', { name: /^Tasks/ }).click();
  await until(async () => (await A.p.locator('text=Book train').count()) > 0, 'owner sees invitee task');
  ok(true, "invitee's change reaches the owner");

  // Offline queue: A goes offline, edits, comes back.
  await A.ctx.setOffline(true);
  await A.p.getByRole('textbox', { name: 'Add task', exact: true }).fill('Water plants');
  await A.p.getByRole('textbox', { name: 'Add task', exact: true }).press('Enter');
  await new Promise((r) => setTimeout(r, 1500));
  const before = await alex.c.from('tasks').select('id').eq('title', 'Water plants');
  ok(before.data.length === 0, 'offline change stays queued on the device');
  await A.ctx.setOffline(false);
  await A.p.evaluate(() => window.dispatchEvent(new Event('online')));
  await until(async () => (await alex.c.from('tasks').select('id').eq('title', 'Water plants')).data.length === 1, 'queued change uploads after reconnect');
  ok(true, 'offline change uploads after reconnect');

  // Expense with exact split syncs as one transaction.
  const { data: members } = await alex.c.from('space_members').select('id, user_id').eq('space_id', couple.id);
  const { error: expErr } = await alex.c.rpc('save_expense', {
    p_id: crypto.randomUUID(), p_space: couple.id, p_title: 'Groceries', p_paid_by: members[0].id, p_currency: 'EUR', p_total: 1001, p_spent_on: '2026-12-13',
    p_shares: [{ member_id: members[0].id, amount_minor: 501 }, { member_id: members[1].id, amount_minor: 500 }],
  });
  ok(!expErr, 'expense + shares saved atomically');
  await S.p.getByRole('button', { name: /^Expenses/ }).click();
  await until(async () => (await S.p.locator('text=Groceries').count()) > 0, 'invitee sees expense');
  ok(true, 'expense reaches the other member');

  ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await b.close();
})().catch(async (e) => {
  console.error(e);
  // Keep what each phone showed when it failed, for debugging.
  if (process.env.E2E_SHOTS) await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.E2E_SHOTS}/sync-fail-${i}.png` }).catch(() => {})));
  process.exit(1);
});
