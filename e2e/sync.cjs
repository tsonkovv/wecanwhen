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
  await A.p.click('button:has-text("Try it without an account")'); // on-device first run (WCW-043: sign-up is the default)
  await A.p.fill('input[autocomplete="given-name"]', 'Alex');
  await A.p.getByRole('button', { name: 'Continue' }).click();
  await A.p.getByRole('button', { name: 'Skip, I’ll send a free-time link instead' }).click();
  await A.p.getByRole('radio', { name: 'Couple' }).check({ force: true });
  await A.p.getByLabel('Your partner’s name').fill('Robin');
  await A.p.getByRole('button', { name: /^Create/ }).click();
  await A.p.getByRole('navigation', { name: 'Main' }).waitFor();
  await A.p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spaces' }).click();
  await A.p.getByRole('link', { name: /Couple/ }).first().click();
  await A.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).fill('2 oat milk, bread');
  await A.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).press('Enter');
  ok(await A.p.locator('text=oat milk').count() > 0, 'device A works offline-first before sign-in');
  // Kept for myself, in the Personal space: a cost, and a shift painted on the calendar (it lands in every space I'm in).
  const onDevice = () => A.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); const own = s.spaces.find((x) => x.kind === 'personal').id; return { own, costs: s.expenses.filter((x) => x.spaceId === own).map((x) => x.title), times: s.availability.filter((x) => x.spaceId === own).length }; });
  await A.p.goto(`${B}/app/space?id=${(await onDevice()).own}&tab=money`, { waitUntil: 'networkidle' });
  await A.p.getByRole('button', { name: 'Add a cost', exact: true }).first().click();
  const form = A.p.getByRole('dialog').filter({ has: A.p.getByRole('textbox', { name: /^What for/ }) }).last();
  await form.getByRole('textbox', { name: /^What for/ }).fill('Coffee');
  await form.getByLabel('Amount').fill('4');
  await form.locator('button[type=submit]').click();
  await A.p.goto(B + '/app/paint', { waitUntil: 'networkidle' });
  await A.p.getByRole('button', { name: /^Night/ }).click();
  await A.p.locator('.paint-day.is-today').click();
  await until(async () => { const x = await onDevice(); return x.costs.join() === 'Coffee' && x.times === 1; }, 'a cost and a shift are kept in Personal on the device');
  await A.ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(alex.session));
  await A.p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await until(async () => (await A.p.getByRole('status').allTextContents()).some((t) => t.trim().startsWith('Synced')), 'device A reports Synced');
  ok(true, 'device A signed in and synced');

  const { data: spaces } = await alex.c.from('spaces').select('id, name, kind');
  const couple = spaces.find((s) => s.kind === 'couple');
  ok(couple && spaces.filter((s) => s.kind === 'personal').length === 1, 'import: one personal space (merged) + the couple space in the account');
  const personal = spaces.find((s) => s.kind === 'personal');
  const { data: myRow } = await alex.c.from('space_members').select('id').eq('space_id', personal.id).single();
  const { data: ownCosts } = await alex.c.from('expenses').select('title, paid_by, expense_shares(member_id)').eq('space_id', personal.id);
  const { data: ownTimes } = await alex.c.from('availability').select('member_id').eq('space_id', personal.id);
  ok(ownCosts.length === 1 && ownCosts[0].title === 'Coffee' && ownCosts[0].paid_by === myRow.id && ownCosts[0].expense_shares[0].member_id === myRow.id, 'import: a cost of my own is in the account, paid by me');
  ok(ownTimes.length === 1 && ownTimes[0].member_id === myRow.id, 'import: a shift of my own is in the account, as mine');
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

  // Before anybody had to answer for themselves, a phone could answer and vote for a name (WCW-256): one of each is left here.
  const row = async (what, q) => { const { data, error } = await q; if (error) throw new Error(`${what}: ${error.message}`); return data; };
  const people2 = await row('people', alex.c.from('space_members').select('id, display_name, user_id').eq('space_id', couple.id));
  const [alexIn, robinIn] = [people2.find((m) => m.user_id).id, people2.find((m) => !m.user_id).id];
  const soon = new Date(); soon.setDate(soon.getDate() + 3); soon.setHours(19, 0, 0, 0);
  const [plan] = await row('plan', alex.c.from('events').insert({ space_id: couple.id, title: 'Dinner', starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 7_200_000).toISOString() }).select('id'));
  const [poll] = await row('poll', alex.c.from('polls').insert({ space_id: couple.id, question: 'Where to?' }).select('id'));
  const [ramen, pizza] = await row('options', alex.c.from('poll_options').insert([{ space_id: couple.id, poll_id: poll.id, label: 'Ramen', position: 0 }, { space_id: couple.id, poll_id: poll.id, label: 'Pizza', position: 1 }]).select('id'));
  await row('answer for a name', alex.c.from('event_responses').insert({ space_id: couple.id, event_id: plan.id, member_id: robinIn, answer: 'no' }));
  await row('vote for a name', alex.c.from('poll_votes').insert({ space_id: couple.id, option_id: ramen.id, member_id: robinIn }));
  const here = (d) => d.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); const c = s.spaces.find((x) => x.kind === 'couple'); const name = (id) => c.members.find((m) => m.id === id)?.name ?? id; return { rsvp: Object.entries(s.events.find((e) => e.title === 'Dinner')?.rsvp ?? {}).map(([k, v]) => `${name(k)} ${v}`).sort().join(), votes: s.polls.find((x) => x.question === 'Where to?')?.options.map((o) => `${o.label}: ${o.votes.map(name).sort().join()}`).join(' | ') }; });
  await until(async () => (await here(A)).votes, 'the plan and the poll reach the phone');
  let shows = await here(A);
  ok(shows.rsvp === '' && shows.votes === 'Ramen:  | Pizza: ', `what was said for a name isn't shown as its word (${JSON.stringify(shows)})`);

  // Invite: Alex invites Robin's placeholder; Sam opens the link and takes it over.
  await A.p.getByRole('button', { name: /^People/ }).click();
  await A.p.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__sent = d; } }));
  await A.p.getByRole('button', { name: 'Invite Robin', exact: true }).click();
  await A.p.getByRole('dialog', { name: 'Invite Robin' }).getByRole('button', { name: 'Send invite' }).click();
  await until(async () => (await A.p.evaluate(() => window.__sent?.url ?? '')).includes('/app/join#t='), 'invite sent');
  const { url: link, text } = await A.p.evaluate(() => window.__sent);
  await A.p.getByText('Invite sent', { exact: true }).waitFor();
  ok(/^Robin, I’m inviting you to our space “Couple” on WeCanWhen\.$/.test(text), 'owner sent a one-time invite link (token in URL fragment), and Robin’s row says so');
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
  const again = await sam.c.rpc('claim_invitation', { p_token: new URLSearchParams(new URL(link).hash.slice(1)).get('t') });
  ok(!again.error && again.data === couple.id, 'the invitee’s own link leads back into the space (that it lets nobody else in: claim_again_test.sql, WCW-274)');

  // Each answers on their own phone, and it shows on the other's (WCW-256).
  ok((await row('answers', alex.c.from('event_responses').select('member_id').eq('event_id', plan.id))).length === 0 && (await row('votes', alex.c.from('poll_votes').select('member_id').in('option_id', [ramen.id, pizza.id]))).length === 0, 'joining: what was said for the name is gone, so Robin starts without an answer');
  const day = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
  for (const d of [A, S]) {
    await d.p.goto(`${B}/app/calendar?date=${day}`, { waitUntil: 'networkidle' });
    await d.p.getByText('Dinner', { exact: true }).first().click();
    await d.p.getByTestId('my-answer').waitFor();
    ok(await d.p.getByRole('button', { name: /: (Going|Maybe|Can’t)$/ }).count() === 3, `${d === A ? 'Alex' : 'Robin'} is asked, and nobody else on that phone`);
  }
  const theirs = (d) => d.p.getByRole('list', { name: 'Who’s in' }).getByRole('listitem');
  await S.p.getByTestId('my-answer').getByRole('button', { name: /: Going$/ }).click();
  await until(async () => /Going/.test(await theirs(A).innerText()), 'Robin says Going: it shows on Alex’s phone, open as it is');
  await A.p.getByTestId('my-answer').getByRole('button', { name: /: Maybe$/ }).click();
  await until(async () => /Maybe/.test(await theirs(S).innerText()), 'Alex says Maybe: it shows on Robin’s phone');
  const said = await row('answers', alex.c.from('event_responses').select('member_id, answer').eq('event_id', plan.id));
  ok(said.length === 2 && said.find((x) => x.member_id === robinIn)?.answer === 'going' && said.find((x) => x.member_id === alexIn)?.answer === 'maybe', 'two answers in the account, each from its own person');
  await S.p.getByTestId('my-answer').getByRole('button', { name: /: Going$/ }).click();
  await until(async () => /No answer yet/.test(await theirs(A).innerText()), 'Robin takes it back: Alex’s phone says no answer yet');
  ok(true, 'answers go from phone to phone, and are taken back the same way');
  for (const d of [A, S]) await d.p.goto(`${B}/app/space?id=${couple.id}&tab=polls`, { waitUntil: 'networkidle' });
  await S.p.getByRole('checkbox', { name: /^Pizza/ }).check();
  await A.p.getByRole('checkbox', { name: /^Ramen/ }).check();
  const both = 'Ramen: Alex | Pizza: Robin';
  await until(async () => (await here(A)).votes === both && (await here(S)).votes === both, 'both votes on both phones');
  ok(true, 'votes too: each its own, both on both phones');
  for (const d of [A, S]) await d.p.goto(`${B}/app/space?id=${couple.id}`, { waitUntil: 'networkidle' });

  // Invitee adds a task; owner sees it.
  await S.p.getByRole('button', { name: /^Tasks/ }).click();
  await S.p.getByRole('textbox', { name: 'Add task', exact: true }).fill('Book train');
  await S.p.getByRole('textbox', { name: 'Add task', exact: true }).press('Enter');
  await A.p.getByRole('button', { name: /^Tasks/ }).click();
  await until(async () => (await A.p.locator('text=Book train').count()) > 0, 'owner sees invitee task');
  ok(true, "invitee's change reaches the owner");

  // The space is Alex's: its name and who is in it are Alex's to change, and nobody else is offered that (WCW-238).
  const settings = async (p) => { await p.getByRole('button', { name: /^People/ }).click(); await p.getByRole('button', { name: /Space settings/ }).click(); await p.getByRole('button', { name: 'Download this space' }).waitFor(); };
  await settings(S.p);
  const offered = (p) => Promise.all([p.getByLabel('Space name', { exact: true }), p.getByRole('textbox', { name: 'Add a person' }), p.getByRole('button', { name: /^More for / })].map((l) => l.count()));
  ok((await offered(S.p)).join() === '0,0,0' && await S.p.getByText('2 of 4 people on Free').isVisible() && await S.p.getByRole('button', { name: 'Leave space', exact: true }).isVisible(), 'the invited person sees who is in the space and can leave it; its name and its people are not theirs to change');
  await settings(A.p);
  ok((await offered(A.p)).join() === '1,1,1', 'the owner can change both');
  await A.p.getByLabel('Space name', { exact: true }).fill('Couple at home');
  await A.p.getByRole('button', { name: 'Save name' }).click();
  await until(async () => (await S.p.getByRole('heading', { name: 'Couple at home' }).count()) > 0, 'the new name reaches the other person');
  ok((await alex.c.from('spaces').select('id').eq('id', couple.id).eq('name', 'Couple at home')).data.length === 1, 'the owner gives the same space a new name, and it reaches the other person');
  await A.p.getByRole('button', { name: /^Tasks/ }).click();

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
  await S.p.getByRole('button', { name: /^Costs/ }).click();
  await until(async () => (await S.p.locator('text=Groceries').count()) > 0, 'invitee sees expense');
  ok(true, 'expense reaches the other member');

  // One phone changes something without a connection while the other person deletes it: it stays deleted (WCW-234).
  const offline = (d) => d.ctx.setOffline(true);
  const backOnline = async (d) => {
    await d.ctx.setOffline(false);
    await d.p.evaluate(() => window.dispatchEvent(new Event('online')));
    await until(() => d.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-outbox-v1') || '[]').length === 0), 'nothing waits on the phone any more');
  };
  await offline(A);
  await A.p.getByRole('checkbox', { name: 'Water plants' }).check();
  ok(!(await sam.c.from('tasks').delete().eq('title', 'Water plants')).error, 'the other person deletes a to-do');
  await backOnline(A);
  await until(async () => (await A.p.getByText('Water plants', { exact: true }).count()) === 0, 'the deleted to-do leaves the phone that ticked it');
  ok((await alex.c.from('tasks').select('id').eq('title', 'Water plants')).data.length === 0, 'and ticking it offline does not bring it back for everybody');

  // Both correct the same cost, one of them without a connection: it counts once, as it got there first.
  const correct = async (p, amount) => {
    await p.getByRole('button', { name: 'More for Groceries' }).first().click();
    await p.getByRole('menu').getByRole('menuitem', { name: 'Edit' }).click();
    const cost = p.getByRole('dialog').filter({ has: p.getByRole('heading', { name: 'Change cost' }) });
    await cost.getByRole('button', { name: 'Equally' }).click();
    await cost.getByRole('textbox', { name: 'Amount' }).fill(amount);
    await cost.getByRole('button', { name: /^Save/ }).click();
    await cost.waitFor({ state: 'hidden' });
  };
  const groceries = async () => (await alex.c.from('expenses').select('total_minor').eq('title', 'Groceries')).data.map((x) => x.total_minor).join();
  const counted = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).expenses.filter((x) => x.title === 'Groceries').map((x) => x.totalMinor).join());
  await A.p.getByRole('button', { name: /^Costs/ }).click();
  await A.p.getByRole('button', { name: 'More for Groceries' }).first().waitFor();
  await offline(A);
  await correct(A.p, '12');
  await correct(S.p, '11');
  await until(async () => (await groceries()) === '1100', 'the correction made with a connection is in the account');
  await backOnline(A);
  await until(async () => (await counted(A.p)) === '1100', 'the phone that was offline takes it over');
  ok((await groceries()) === '1100' && (await counted(S.p)) === '1100', 'a cost two people corrected counts once');
  await correct(A.p, '13');
  await until(async () => (await groceries()) === '1300' && (await counted(S.p)) === '1300', 'the next correction reaches everybody');
  ok(true, 'and it can still be corrected');

  // A third phone made a space of its own first, and the account has no room for one more (WCW-237).
  const { data: flatId, error: flatErr } = await alex.c.rpc('create_space', { p_name: 'Flat', p_kind: 'household', p_people: [] });
  ok(!flatErr, 'the account now runs its two shared spaces');
  const C = await device(b, null, errors);
  await C.p.goto(B + '/app', { waitUntil: 'networkidle' });
  await C.p.click('button:has-text("Try it without an account")');
  await C.p.fill('input[autocomplete="given-name"]', 'Alex');
  await C.p.getByRole('button', { name: 'Continue' }).click();
  await C.p.getByRole('button', { name: 'Skip, I’ll send a free-time link instead' }).click();
  await C.p.getByRole('radio', { name: 'Friends' }).check({ force: true });
  await C.p.getByRole('button', { name: /^Create/ }).click();
  const spacesOf = (p) => p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Spaces' });
  await spacesOf(C.p).click();
  await C.p.getByRole('link', { name: /Friends/ }).first().click();
  await C.p.getByRole('button', { name: /^Shopping/ }).click();
  await C.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).fill('climbing chalk');
  await C.p.getByRole('textbox', { name: 'Add shopping items', exact: true }).press('Enter');
  await C.ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(alex.session));
  await C.p.goto(B + '/app/you', { waitUntil: 'networkidle' });
  await until(async () => (await C.p.getByRole('status').allTextContents()).some((t) => /^Only on this device: Friends\. Free includes 2 shared spaces/.test(t.trim())), 'Settings says which space stays on this device, and why');
  const shot = async (name) => { if (process.env.E2E_SHOTS) { await C.p.waitForTimeout(2500); await C.p.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }); } };
  await shot('sync-only-here-settings');
  await spacesOf(C.p).click();
  const kept = C.p.getByRole('link', { name: /Friends.*Only on this device/ });
  await kept.waitFor();
  ok(await C.p.getByRole('link', { name: /Only on this device/ }).count() === 1 && await C.p.getByRole('link', { name: /Flat|Couple/ }).count() === 2, 'no room for a third shared space: it stays on this phone, next to the two from the account');
  await shot('sync-only-here');
  await kept.click();
  await C.p.getByRole('button', { name: /^Shopping/ }).click();
  await C.p.getByText('climbing chalk', { exact: true }).waitFor();
  const friends = C.p.url();
  ok((await alex.c.from('shopping_items').select('id').eq('title', 'climbing chalk')).data.length === 0, 'with everything in it, and nothing of it in the account');
  // The line drops right after the server made the space: the answer never arrives (WCW-235).
  let answers = 0;
  await C.ctx.route('**/rest/v1/rpc/save_space', async (route) => {
    const response = await route.fetch();
    if (response.ok() && ++answers === 1) return route.abort('connectionreset');
    return route.fulfill({ response });
  });
  await C.p.goto(`${B}/app/space?id=${flatId}&tab=people`, { waitUntil: 'networkidle' });
  await C.p.getByRole('button', { name: /Space settings/ }).click();
  await C.p.getByRole('button', { name: 'Delete space', exact: true }).click();
  await C.p.getByRole('alertdialog').getByRole('button', { name: 'Delete space' }).click();
  const made = async () => (await alex.c.from('spaces').select('id').eq('name', 'Friends')).data;
  await until(async () => (await made()).length === 1 && answers === 1, 'the space goes up once another one is gone');
  await C.p.evaluate(() => window.dispatchEvent(new Event('online'))); // the line is back
  await until(async () => (await alex.c.from('shopping_items').select('id, spaces(name)').eq('title', 'climbing chalk')).data[0]?.spaces?.name === 'Friends', 'with everything in it');
  ok(answers === 2 && (await made()).length === 1 && (await made())[0].id === new URL(friends).searchParams.get('id'), 'the answer got lost: the next try finds the space, there is no second one, and it is at the address it had on this phone');
  await until(async () => (await C.p.getByRole('link', { name: /Friends/ }).count()) === 1 && (await C.p.getByText('Only on this device').count()) === 0, 'the list no longer says it is only on this device');
  ok(true, 'once another shared space is deleted it goes into the account by itself, with everything in it');

  ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await b.close();
})().catch(async (e) => {
  console.error(e);
  // Keep what each phone showed when it failed, for debugging.
  if (process.env.E2E_SHOTS) await Promise.all(pages.map((p, i) => p.screenshot({ path: `${process.env.E2E_SHOTS}/sync-fail-${i}.png` }).catch(() => {})));
  process.exit(1);
});
