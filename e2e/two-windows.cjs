// The app open in two windows on one device, signed in (WCW-233). Supabase is a small pretend
// database with fictional data (build: see scripts/e2e-cloud.mjs); the browser's storage, its news
// to other windows and its locks are the real ones.
//  - Added in one window while the other one downloads: it stays, and goes into the account.
//  - Each window shows what was done in the other one, and every change goes up once.
//  - Offline, the changes of both windows wait together, and go up together.
//  - A new space is made once, with what is in it.
//  - A window that fell asleep in the middle holds the other one up for a moment only, and wakes up to the news.
// SHOTS=dir keeps screenshots.
const { chromium } = require('playwright');
const path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SHOTS;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b, m) => {
  const [x, y] = [a, b].map((v) => JSON.stringify(v));
  if (x !== y) throw new Error(`FAIL: ${m}\n  wanted ${y}\n  got    ${x}`);
  console.log('✓', m);
};
/** Waits until `read` gives this, and says what it gave if it never does. */
const becomes = async (read, wanted, m, ms = 15000) => {
  let got;
  for (const t = Date.now(); Date.now() - t < ms; await wait(100)) {
    got = await read();
    if (JSON.stringify(got) === JSON.stringify(wanted)) break;
  }
  same(got, wanted, m);
};
const U = '00000000-0000-4000-8000-000000000233';
const HOME = '00000000-0000-4000-8000-0000000002a3';
const M = '00000000-0000-4000-8000-0000000002b3';
const M2 = '00000000-0000-4000-8000-0000000002c3';

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { viewport: { width: 1100, height: 800 }, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  const session = JSON.stringify({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user });
  await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, session);

  /* the pretend database */
  const db = {
    profiles: [{ id: U, display_name: 'Pat', currency: 'EUR', avatar: null }],
    spaces: [{ id: HOME, name: 'Home', kind: 'couple', owner_id: U, created_at: '2026-12-14T10:00:00Z', archived_at: null }],
    space_members: [
      { id: M, space_id: HOME, user_id: U, display_name: 'Pat', role: 'owner', avatar: null },
      { id: M2, space_id: HOME, user_id: null, display_name: 'Sam', role: 'member', avatar: null },
    ],
  };
  /** What was sent up: things on shopping lists, and new spaces. */
  const sent = [];
  /** Holds back one window's answers to its question for the shopping list, until it is let go. */
  let slow = null;
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }).catch(() => {}); // the window may be gone
  const NOT_A_FILTER = ['select', 'order', 'offset', 'limit', 'on_conflict', 'columns'];
  await ctx.route((u) => u.origin !== new URL(B).origin, async (route) => {
    const r = route.request(), url = new URL(r.url()), p = url.pathname;
    if (url.origin !== SB || p.startsWith('/realtime/')) return route.abort();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(route, user) : json(route, {}, 404);
    const body = r.postData() ? JSON.parse(r.postData()) : null;
    if (p === '/rest/v1/rpc/save_space') {
      sent.push(body.p_name);
      const mine = { id: '00000000-0000-4000-8000-0000000002d3', space_id: body.p_id, user_id: U, display_name: 'Pat', role: 'owner', avatar: null };
      if (!db.spaces.some((x) => x.id === body.p_id)) {
        db.spaces.push({ id: body.p_id, name: body.p_name, kind: body.p_kind, owner_id: U, created_at: new Date().toISOString(), archived_at: null });
        db.space_members.push(mine);
      }
      return json(route, mine.id);
    }
    if (!p.startsWith('/rest/v1/') || p.startsWith('/rest/v1/rpc/')) return json(route, null);
    const table = p.split('/').pop(), rows = (db[table] ??= []);
    const hit = (x) => [...url.searchParams].every(([k, v]) => NOT_A_FILTER.includes(k) || (v.startsWith('eq.') ? String(x[k]) === v.slice(3) : v.startsWith('in.(') ? v.slice(4, -1).split(',').includes(String(x[k])) : true));
    if (r.method() === 'GET') {
      if ((url.searchParams.get('select') || '').includes('spaces!inner')) return json(route, db.space_members.filter((x) => x.user_id === U).map((x) => ({ role: x.role, spaces: db.spaces.find((s) => s.id === x.space_id) })));
      const out = structuredClone(rows.filter(hit)); // as it is now, however long the answer takes
      if (slow && table === 'shopping_items' && r.frame().page() === slow.page) { slow.asked(); await slow.until; }
      return json(route, (r.headers().accept || '').includes('vnd.pgrst.object') ? out[0] ?? null : out);
    }
    if (r.method() === 'POST') {
      for (const row of [body].flat()) {
        const i = rows.findIndex((x) => x.id === row.id);
        if (i < 0) rows.push({ created_at: new Date().toISOString(), ...row });
        else rows[i] = { ...rows[i], ...row };
        if (table === 'shopping_items') sent.push(row.title);
      }
      return json(route, null, 201);
    }
    const f = rows.filter(hit);
    if (r.method() === 'PATCH') f.forEach((x) => Object.assign(x, body));
    if (r.method() === 'DELETE') db[table] = rows.filter((x) => !f.includes(x));
    return json(route, f);
  });

  /* the two windows */
  const errors = [];
  async function open(url) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(B + url);
    return page;
  }
  const space = `/app/space?id=${HOME}`;
  const stored = (key) => a.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), key);
  const onDevice = async () => (await stored('wcw-data-v1')).shopping.map((x) => x.title).sort();
  const waiting = async () => (await stored('wcw-outbox-v1')).filter((x) => x.kind === 'shopping').length;
  const inAccount = () => (db.shopping_items ?? []).map((x) => x.title).sort();
  const shows = (p) => p.getByRole('checkbox', { name: /^In the basket: / }).evaluateAll((l) => l.map((x) => (x.getAttribute('aria-label') || x.labels[0].textContent).replace('In the basket: ', '').trim()).sort());
  const add = async (p, title) => {
    const f = p.getByRole('textbox', { name: 'Add shopping items', exact: true });
    await f.fill(title);
    await f.press('Enter');
  };
  const look = (p) => p.evaluate(() => window.dispatchEvent(new Event('online'))); // it downloads now
  function holdBack(page) {
    let asked, go;
    const reached = new Promise((r) => { asked = r; }), until = new Promise((r) => { go = r; });
    slow = { page, asked, until };
    return { reached, go: () => { slow = null; go(); } };
  }

  const a = await open('/app');
  await a.waitForFunction((id) => JSON.parse(localStorage.getItem('wcw-data-v1') || '{}').spaces?.some((s) => s.id === id), HOME, { timeout: 20000 });
  await a.goto(B + space);
  const c = await open(space);
  for (const p of [a, c]) await p.getByRole('textbox', { name: 'Add shopping items', exact: true }).waitFor({ timeout: 20000 });
  await add(a, 'Bread');
  await becomes(inAccount, ['Bread'], 'something added in one window goes into the account');
  await becomes(() => shows(c), ['Bread'], 'and is on the other window’s screen');

  {
    const { reached, go } = holdBack(c);
    await look(c);
    await reached;
    await add(a, 'Milk');
    await wait(50);
    go(); // an answer from before the milk
    await becomes(inAccount, ['Bread', 'Milk'], 'added while the other window downloads: it goes into the account');
    await wait(1500);
    same([await onDevice(), await shows(a), await shows(c), await waiting()], [['Bread', 'Milk'], ['Bread', 'Milk'], ['Bread', 'Milk'], 0], 'and stays on the device and on both screens');
  }

  await Promise.all([add(a, 'Eggs'), add(c, 'Rice')]);
  await becomes(inAccount, ['Bread', 'Eggs', 'Milk', 'Rice'], 'added in both windows at the same time: both go into the account');
  await becomes(() => shows(a), ['Bread', 'Eggs', 'Milk', 'Rice'], 'and both are on the one screen');
  await becomes(() => shows(c), ['Bread', 'Eggs', 'Milk', 'Rice'], 'and on the other');
  same([...sent].sort(), ['Bread', 'Eggs', 'Milk', 'Rice'], 'every change went up once');

  await ctx.setOffline(true);
  await add(a, 'Soap');
  await add(c, 'Tea');
  await becomes(waiting, 2, 'offline: the changes of both windows wait');
  await ctx.setOffline(false);
  await becomes(inAccount, ['Bread', 'Eggs', 'Milk', 'Rice', 'Soap', 'Tea'], 'online again: they go up');
  same(sent.length, 6, 'each of them once');

  {
    const { reached, go } = holdBack(c);
    await look(c);
    await reached;
    const cdp = await ctx.newCDPSession(c);
    await cdp.send('Debugger.enable');
    await cdp.send('Debugger.pause'); // nothing runs in it any more, as when a phone puts an app to sleep
    await add(a, 'Coffee');
    await becomes(inAccount, ['Bread', 'Coffee', 'Eggs', 'Milk', 'Rice', 'Soap', 'Tea'], 'a window that fell asleep in the middle holds the other one up for a moment only', 30000);
    await cdp.send('Debugger.resume');
    await cdp.send('Debugger.disable');
    go(); // the answer from before the coffee
    await becomes(() => shows(c), ['Bread', 'Coffee', 'Eggs', 'Milk', 'Rice', 'Soap', 'Tea'], 'and wakes up to the news');
    await wait(1500);
    same([await onDevice(), await waiting()], [['Bread', 'Coffee', 'Eggs', 'Milk', 'Rice', 'Soap', 'Tea'], 0], 'and its old answer takes nothing away');
  }

  await a.goto(B + '/app/spaces');
  await a.getByRole('button', { name: 'New', exact: true }).click();
  const form = a.getByRole('dialog', { name: 'New shared space' });
  await form.getByRole('textbox', { name: 'Name', exact: true }).fill('Flat');
  await form.getByRole('button', { name: 'Create “Flat”' }).click();
  await a.waitForURL(/\/app\/space\?id=/);
  const flat = new URL(a.url()).searchParams.get('id');
  await a.goto(`${B}/app/space?id=${flat}&tab=shopping`);
  await add(a, 'Paint');
  await becomes(() => [db.spaces.map((x) => x.name).sort(), db.shopping_items.find((x) => x.title === 'Paint')?.space_id], [['Flat', 'Home'], flat], 'a new space goes into the account, with what is in it');
  await wait(2500);
  same([sent.filter((x) => x === 'Flat').length, (await stored('wcw-data-v1')).spaces.map((x) => x.name).sort()], [1, ['Flat', 'Home']], 'made once, although both windows know of it');

  if (SHOTS) await a.screenshot({ path: path.join(SHOTS, 'two-windows.png') });
  same(errors, [], 'no page errors');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
