// WCW-252: what two people worked out on a free-time link, kept by somebody who is signed in. Supabase is a
// small pretend database with fictional data (build: see scripts/e2e-cloud.mjs).
//  - Opened from a chat in a fresh page and kept: the space goes into the account and stays. It used to be gone
//    a second later, because nothing outside /app listened for changes and the next download took it away.
//  - Kept again with the same person: the same space, with the new times in place of the old ones.
//    Opened once more it is kept already, and counted once. A plan before the other one has joined says who sees it when.
//  - The other one has joined: their own times stay theirs.
//  - The account can't be reached: nothing is kept and it says so, instead of a space that is gone later.
//  - Signing up after a link: the name given there is filled in, and a reload while waiting for the code returns to it.
//   BASE_URL=http://localhost:3100 node e2e/keep-linked.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (read, m, ms = 15000) => {
  let got;
  for (const t = Date.now(); Date.now() - t < ms; await wait(100)) if ((got = await read())) return got;
  throw new Error('FAIL (never came): ' + m);
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const U = uuid(252), ALEX = uuid(251), PERSONAL = uuid(1), TRIP = uuid(2);

/** Saturday 26 December 2026, ten in the morning in Prague. */
const NOW = new Date('2026-12-26T10:00:00+01:00');
/** A link as it is sent: people as [name, one hex digit a day, votes], 1 morning, 2 afternoon, 4 evening, 8 night. */
const linkOf = (people, ideas = [], week = '2026-12-26') => `${B}/t#2${b64([week, 'w', people, ideas])}`;

/** Sam's phone, signed in and used before; `db`: what the account has. */
async function phone(b, db, { signedIn = true } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const exp = Math.floor(NOW / 1000) + 360_000;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'sam@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const session = JSON.stringify({ access_token: jwt, token_type: 'bearer', expires_in: 360_000, expires_at: exp, refresh_token: 'r1', user });
  await ctx.addInitScript((s) => {
    try { if (s && !localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); localStorage.setItem('wcw-together-name', 'Sam'); } catch {}
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} });
  }, signedIn ? session : '');
  const sent = [], counted = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }).catch(() => {});
  const NOT_A_FILTER = ['select', 'order', 'offset', 'limit', 'on_conflict', 'columns'];
  await ctx.route((u) => u.origin !== new URL(B).origin, async (route) => {
    const r = route.request(), url = new URL(r.url()), p = url.pathname;
    if (url.origin !== SB || p.startsWith('/realtime/')) return route.abort();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === '/auth/v1/otp') { sent.push(JSON.parse(r.postData()).email); return json(route, {}); }
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(route, user) : json(route, {}, 404);
    const body = r.postData() ? JSON.parse(r.postData()) : null;
    if (p === '/rest/v1/rpc/save_space') {
      sent.push(body.p_name);
      const mine = { id: uuid(900 + db.space_members.length), space_id: body.p_id, user_id: U, display_name: 'Sam', role: 'owner', avatar: null };
      if (!db.spaces.some((x) => x.id === body.p_id)) {
        db.spaces.push({ id: body.p_id, name: body.p_name, kind: body.p_kind, owner_id: U, created_at: NOW.toISOString(), archived_at: null });
        db.space_members.push(mine);
      }
      return json(route, db.space_members.find((m) => m.space_id === body.p_id && m.user_id === U).id);
    }
    if (p.startsWith('/rest/v1/rpc/count_')) counted.push(Object.values(body ?? {}).join());
    if (!p.startsWith('/rest/v1/') || p.startsWith('/rest/v1/rpc/')) return json(route, null);
    const table = p.split('/').pop(), rows = (db[table] ??= []);
    const hit = (x) => [...url.searchParams].every(([k, v]) => NOT_A_FILTER.includes(k) || (v.startsWith('eq.') ? String(x[k]) === v.slice(3) : v.startsWith('in.(') ? v.slice(4, -1).split(',').includes(String(x[k])) : true));
    if (r.method() === 'GET') {
      if ((url.searchParams.get('select') || '').includes('spaces!inner')) return json(route, db.space_members.filter((x) => x.user_id === U).map((x) => ({ role: x.role, spaces: db.spaces.find((s) => s.id === x.space_id) })));
      const out = rows.filter(hit);
      return json(route, (r.headers().accept || '').includes('vnd.pgrst.object') ? out[0] ?? null : out);
    }
    if (r.method() === 'POST') {
      for (const row of [body].flat()) {
        const i = rows.findIndex((x) => x.id === row.id);
        if (i < 0) rows.push({ created_at: NOW.toISOString(), ...row });
        else rows[i] = { ...rows[i], ...row };
      }
      return json(route, null, 201);
    }
    const f = rows.filter(hit);
    if (r.method() === 'PATCH') f.forEach((x) => Object.assign(x, body));
    if (r.method() === 'DELETE') db[table] = rows.filter((x) => !f.includes(x));
    return json(route, f);
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install({ time: NOW }); // and it goes on: a change goes up once it is a moment old
  return { ctx, p, db, sent, counted, errors };
}
const account = (more = {}) => ({
  profiles: [{ id: U, display_name: 'Sam', currency: 'EUR', avatar: null }],
  spaces: [{ id: PERSONAL, name: 'Personal', kind: 'personal', owner_id: U, created_at: '2026-12-01T10:00:00Z', archived_at: null }, ...(more.spaces ?? [])],
  space_members: [{ id: uuid(11), space_id: PERSONAL, user_id: U, display_name: 'Sam', role: 'owner', avatar: null }, ...(more.space_members ?? [])],
  availability: more.availability ?? [],
});
const data = (P) => P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1') || '{}'));
const couples = async (P) => ((await data(P)).spaces ?? []).filter((s) => s.kind === 'couple');
const waiting = (P) => P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-outbox-v1') || '[]').length);
/** The app opened once, so that this phone has the account's data. */
async function used(b, db) {
  const P = await phone(b, db);
  await P.p.goto(B + '/app');
  await until(async () => (await data(P)).cloud?.userId === U && (await data(P)).spaces?.length === db.spaces.length, 'this phone has the account’s data');
  return P;
}
/** The link from a chat: a page of its own, not one reached inside the app. */
async function keep(P, link) {
  await P.p.goto('about:blank');
  await P.p.goto(link);
  await P.p.getByTestId('best-bet').waitFor();
  const card = await P.p.locator('.ft-keep').innerText();
  await P.p.getByRole('button', { name: 'Keep it in WeCanWhen' }).click();
  await P.p.waitForURL(/\/app\/find-time/);
  return card;
}

(async () => {
  const b = await chromium.launch();
  const only = process.env.ONLY?.split(',');
  const step = async (name, run) => { if (!only || only.includes(name)) { console.log(`— ${name}`); await run(); } };

  await step('stays', async () => {
    const P = await used(b, account());
    const card = await keep(P, linkOf([['Alex', '4444444', '1'], ['Sam', '4040400', '1']], ['Dinner']));
    ok(/It goes into your account\. Alex sees it after joining with your invite\./.test(card), 'signed in, the card says that it goes into the account');
    await until(() => P.sent.includes('Sam & Alex'), 'the kept space goes into the account');
    await until(async () => (await waiting(P)) === 0, 'everything went up');
    await wait(1500);
    const here = await couples(P), s = await data(P);
    ok(here.length === 1 && here[0].name === 'Sam & Alex' && P.db.spaces.some((x) => x.id === here[0].id), 'signed in, kept from a fresh page: the space is there after the download, and in the account');
    ok(s.availability.filter((a) => a.spaceId === here[0].id && a.memberId === 'me' && a.status === 'free').length === 3 && P.db.availability.filter((a) => a.status === 'free').length === 10, 'with the times of both');
    ok(await P.p.getByTestId('carried-best').count() === 1, 'and Find time names the best bet of the link');
    ok(P.db.space_members.some((m) => m.space_id === here[0].id && m.display_name === 'Alex' && !m.user_id), 'Alex is in it by name, not joined yet');
    if (SHOTS) await P.p.screenshot({ path: `${SHOTS}/keep-linked-1.png` });
    ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`);
    await P.ctx.close();
  });

  const mine = (s, id) => s.availability.filter((a) => a.spaceId === id && a.memberId === 'me' && a.status === 'free').map((a) => new Date(a.start).getDate()).sort();
  await step('again', async () => {
    const P = await used(b, account());
    await keep(P, linkOf([['Alex', '4444444', '1'], ['Sam', '4040400', '1']], ['Dinner']));
    await until(async () => (await waiting(P)) === 0 && P.db.spaces.length === 2, 'the first week is in the account');
    await keep(P, linkOf([['Alex', '4444444', '1'], ['Sam', '0400040', '1']], ['Dinner']));
    await until(async () => (await waiting(P)) === 0, 'the second one too');
    await wait(1500);
    const here = await couples(P), s = await data(P);
    ok(here.length === 1 && P.db.spaces.length === 2, `kept again: the same space here and in the account (${P.db.spaces.map((x) => x.name).join(', ')})`);
    const up = P.db.availability.filter((a) => a.status === 'free' && a.space_id === here[0].id);
    ok(mine(s, here[0].id).join() === '27,31' && up.length === 9, `with the newer answer in both (${mine(s, here[0].id).join()}; ${up.length})`);
    // The same one opened again is kept already: the button leads there, and nobody is counted twice.
    const times = () => P.counted.filter((x) => /kept/.test(x)).length, before = times();
    await P.p.goto('about:blank');
    await P.p.goto(linkOf([['Alex', '4444444', '1'], ['Sam', '0400040', '1']], ['Dinner']));
    await P.p.getByRole('button', { name: 'Open the space' }).click();
    await P.p.waitForURL(/\/app\/find-time/);
    await wait(500);
    ok(before === 2 && times() === 2, `kept twice, counted twice, also after opening it again (${before}, ${times()})`);
    // The plan is made before Alex has joined: it says who sees it when, with the invite.
    await P.p.getByTestId('carried-best').getByRole('button', { name: 'Plan' }).click();
    await P.p.getByRole('dialog').getByRole('button', { name: 'Add to calendar' }).click();
    await P.p.getByText('“Dinner” is in the calendar. Alex sees it once they join.').last().waitFor();
    if (SHOTS) await P.p.screenshot({ path: `${SHOTS}/keep-linked-toast.png` });
    await P.p.getByRole('button', { name: 'Invite', exact: true }).last().click();
    await P.p.getByRole('dialog', { name: 'Invite Alex' }).getByRole('button', { name: 'Send invite' }).waitFor();
    ok(true, 'planned before Alex has joined: the message says so and opens the invite');
    // On Sunday the invite asks first, and the weekly question waits its turn.
    await P.p.clock.setSystemTime(new Date('2026-12-27T10:00:00+01:00'));
    await P.p.goto(B + '/app');
    const x = P.p.getByRole('button', { name: 'Hide this card' }).first();
    await P.p.getByText('Only you see this so far. Alex sees it once they join.').waitFor();
    await wait(500);
    ok(await P.p.getByTestId('sunday-minute').count() === 0, 'Sunday: with the invite there, no second question');
    if (SHOTS) await P.p.screenshot({ path: `${SHOTS}/keep-linked-sunday.png` });
    await x.click();
    await P.p.getByTestId('invite-first').waitFor({ state: 'detached' });
    await P.p.reload();
    await P.p.getByTestId('sunday-minute').waitFor();
    ok(true, 'the invite put away: then it asks');
    ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`);
    await P.ctx.close();
  });

  await step('joined', async () => {
    // Alex has joined, and has times of their own in it.
    const member = (n, user_id, display_name, role) => ({ id: uuid(n), space_id: TRIP, user_id, display_name, role, avatar: null });
    const own = { id: uuid(500), space_id: TRIP, member_id: uuid(22), starts_at: '2026-12-29T17:00:00+00:00', ends_at: '2026-12-29T19:00:00+00:00', status: 'free', label: null, created_at: '2026-12-20T10:00:00Z' };
    const P = await used(b, account({ spaces: [{ id: TRIP, name: 'Our place', kind: 'couple', owner_id: U, created_at: '2026-12-02T10:00:00Z', archived_at: null }], space_members: [member(21, U, 'Sam', 'owner'), member(22, ALEX, 'Alex', 'member')], availability: [own] }));
    await P.p.goto('about:blank');
    await P.p.goto(linkOf([['Alex', '4444444', '1'], ['Sam', '4040400', '1']], ['Dinner']));
    await P.p.getByTestId('best-bet').waitFor();
    const card = await P.p.locator('.ft-keep').innerText();
    ok(card.includes('Your times go into “Our place”'), `Alex has joined: the card names the space they share (${card.replace(/\s+/g, ' ')})`);
    await keep(P, linkOf([['Alex', '4444444', '1'], ['Sam', '4040400', '1']], ['Dinner']));
    await until(async () => (await waiting(P)) === 0 && P.db.availability.length > 1, 'Sam’s times went up');
    await wait(1500);
    ok(mine(await data(P), TRIP).join() === '26,28,30' && P.db.spaces.length === 2, 'Sam’s times are in it, no second space');
    const alexs = P.db.availability.filter((a) => a.member_id === uuid(22));
    ok(alexs.length === 1 && alexs[0].id === own.id && alexs[0].starts_at === own.starts_at, 'Alex’s own times are as Alex left them');
    ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`);
    await P.ctx.close();
  });

  await step('unreachable', async () => {
    const P = await used(b, account());
    await P.p.goto('about:blank');
    await P.p.goto(linkOf([['Alex', '4444444', '1'], ['Sam', '4040400', '1']], ['Dinner']));
    await P.p.getByTestId('best-bet').waitFor();
    // The sync code is a file of its own, loaded on the tap: here it doesn't come.
    await P.p.waitForTimeout(500);
    await P.ctx.route(/\/_next\/static\/chunks\/.*\.js/, (r) => r.abort());
    await P.p.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); }).catch(() => {});
    await P.p.getByRole('button', { name: 'Keep it in WeCanWhen' }).click();
    await P.p.getByText('Couldn’t reach your account, so nothing is kept yet.').waitFor();
    ok((await couples(P)).length === 0 && /\/t(\/result)?#/.test(P.p.url()), 'the account can’t be reached: it says so, and nothing is kept');
    await P.ctx.unroute(/\/_next\/static\/chunks\/.*\.js/);
    await P.ctx.close();
  });

  await step('signup', async () => {
    const P = await phone(b, account(), { signedIn: false });
    await P.p.goto(B + '/app');
    const name = P.p.getByRole('textbox', { name: 'First name' });
    await name.waitFor();
    ok(await name.inputValue() === 'Sam', 'the name given on the link is filled in at sign-up');
    await P.p.getByRole('textbox', { name: 'Email' }).fill('sam@example.com');
    await P.p.getByRole('button', { name: 'Create account' }).click();
    await P.p.getByRole('heading', { name: 'Check your email' }).waitFor();
    await P.p.reload();
    await P.p.getByRole('heading', { name: 'Check your email' }).waitFor();
    ok(await P.p.getByText('sam@example.com').isVisible() && await P.p.locator('input[aria-label="Sign-in code"]').isVisible(), 'a reload while waiting for the code comes back to the code');
    await P.p.getByRole('button', { name: 'send a new code' }).click();
    await until(() => P.sent.filter((x) => x === 'sam@example.com').length === 2, 'and a new code can be asked for from there');
    if (SHOTS) await P.p.screenshot({ path: `${SHOTS}/keep-linked-2-code.png` });
    await P.p.getByRole('button', { name: 'Change email' }).click();
    await P.p.reload();
    ok(await P.p.getByRole('heading', { name: 'Create your free account' }).isVisible() || await P.p.getByRole('heading', { name: 'Create your free account' }).waitFor().then(() => true), 'another address: the first step again, also after a reload');
    ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`);
    await P.ctx.close();
  });

  await step('invite', async () => {
    const P = await phone(b, account(), { signedIn: false });
    await keep(P, linkOf([['Alex', '4444444', '1'], ['Sam', '4040400', '1']], ['Dinner']));
    await P.p.goto(`${B}/app/space?id=${(await couples(P))[0].id}&tab=people`);
    await P.p.getByRole('button', { name: 'Sign in with email' }).click();
    await P.p.getByRole('textbox', { name: 'Email', exact: true }).fill('sam@example.com');
    await P.p.getByRole('button', { name: 'Email me a code' }).click();
    await P.p.locator('input[aria-label="Sign-in code"]').waitFor();
    await P.p.reload();
    await P.p.locator('input[aria-label="Sign-in code"]').waitFor();
    ok(await P.p.getByText('sam@example.com').isVisible(), 'signing in to invite: a reload while waiting for the code comes back to the code');
    ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`);
    await P.ctx.close();
  });

  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
