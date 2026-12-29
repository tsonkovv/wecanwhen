// Inviting somebody to a space, from both ends (WCW-257). With accounts on:
//  - The link has a preview of its own in five languages. It used to call itself "Today", without a picture.
//  - There is one way to invite: the button beside a name that nobody has joined as yet, or adding somebody. It opens
//    their invitation, and one tap hands it to the phone's share sheet. "Invite sent" only once that has taken it.
//  - Today and a plan open the same invitation. Whoever opens the link sees the same card.
//  - 320 px in five languages, light and dark. Supabase is a small pretend database with fictional data.
//   BASE_URL=http://localhost:3000 node e2e/invite.cjs     (a build with accounts, see scripts/e2e-cloud.mjs)
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const DICT = Object.fromEntries(['cs', 'pl', 'uk', 'bg'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'))]));
const say = (lang, key, vars = {}) => Object.entries(vars).reduce((t, [k, v]) => t.replace(`{${k}}`, v), DICT[lang]?.[key] ?? key);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const U = uuid(257), HOME = uuid(1), PLAN = uuid(2), SAM = uuid(258);
const soon = new Date(); soon.setDate(soon.getDate() + 3); soon.setHours(19, 0, 0, 0);
const pad = (n) => String(n).padStart(2, '0');
const day = `/app/calendar?date=${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}`;

const errors = [];
/** Alex's phone, signed in, with a space called Couple. `share`: what the phone's share sheet does. */
async function phone(b, { people = ['Robin'], owner = U, lang = 'en', share = 'takes', signedIn = true, expired = false, ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
  const exp = Math.floor(Date.now() / 1000) + (expired ? -60 : 3600);
  const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'alex@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
  await ctx.addInitScript(([session, lang, share]) => {
    if (session && !localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', session);
    if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang }));
    window.__shared = []; window.__copied = []; window.__share = share;
    const put = (k, value) => Object.defineProperty(navigator, k, { configurable: true, value });
    put('share', share === 'none' ? undefined : async (d) => { if (window.__share !== 'takes') throw new DOMException('no', window.__share); window.__shared.push(d); });
    put('clipboard', { writeText: async (t) => { if (window.__noCopy) throw new Error('no'); window.__copied.push(t); } });
  }, [signedIn ? JSON.stringify({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user }) : '', lang, share]);
  const db = {
    profiles: [{ id: U, display_name: 'Alex', currency: 'EUR', avatar: 'fox' }],
    spaces: [{ id: HOME, name: 'Couple', kind: 'couple', owner_id: owner, created_at: '2026-12-14T10:00:00Z', archived_at: null }],
    space_members: [
      { id: uuid(10), space_id: HOME, user_id: U, display_name: 'Alex', role: owner === U ? 'owner' : 'member', avatar: 'fox' },
      ...(owner === U ? [] : [{ id: uuid(19), space_id: HOME, user_id: owner, display_name: 'Sam', role: 'owner', avatar: null }]),
      ...people.map((n, i) => ({ id: uuid(20 + i), space_id: HOME, user_id: null, display_name: n, role: 'member', avatar: null })),
    ],
    events: [{ id: PLAN, space_id: HOME, title: 'Dinner', starts_at: soon.toISOString(), ends_at: new Date(soon.getTime() + 72e5).toISOString(), all_day: false, created_at: '2026-12-14T10:00:00Z' }],
  };
  const made = [], claimed = [], net = { fails: false };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }).catch(() => {});
  const NOT_A_FILTER = ['select', 'order', 'offset', 'limit', 'on_conflict', 'columns'];
  await ctx.route((u) => u.origin !== new URL(B).origin, async (route) => {
    const r = route.request(), url = new URL(r.url()), p = url.pathname;
    if (url.origin !== SB || p.startsWith('/realtime/')) return route.abort();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p.endsWith('/auth/v1/token')) {
      await new Promise((r) => setTimeout(r, 4000));
      const till = Math.floor(Date.now() / 1000) + 3600;
      return json(route, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp: till, email: user.email })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: till, refresh_token: 'r2', user });
    }
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(route, user) : json(route, {}, 404);
    const body = r.postData() ? JSON.parse(r.postData()) : null;
    if (p.endsWith('/rpc/create_invitation')) {
      if (net.gone) return route.abort();
      if (net.silent) return;
      if (net.fails) return json(route, { message: 'This space is archived. Unarchive it to invite people.' }, 400);
      if (!db.space_members.some((m) => m.id === body.p_member && !m.user_id)) return json(route, { message: 'nobody is invited without a name any more' }, 400);
      made.push(body.p_member);
      return json(route, `tok-${made.length}`);
    }
    if (p.endsWith('/rpc/claim_invitation')) {
      claimed.push(body.p_token);
      return body.p_token === 'used' ? json(route, { message: 'This invite link is invalid or has expired' }, 400) : json(route, HOME);
    }
    if (!p.startsWith('/rest/v1/') || p.startsWith('/rest/v1/rpc/')) return json(route, null);
    const table = p.split('/').pop(), rows = (db[table] ??= []);
    const hit = (x) => [...url.searchParams].every(([k, v]) => NOT_A_FILTER.includes(k) || (v.startsWith('eq.') ? String(x[k]) === v.slice(3) : v.startsWith('in.(') ? v.slice(4, -1).split(',').includes(String(x[k])) : true));
    if (r.method() === 'GET') {
      if ((url.searchParams.get('select') || '').includes('spaces!inner')) return json(route, db.space_members.filter((x) => x.user_id === U).map((x) => ({ role: x.role, spaces: db.spaces.find((s) => s.id === x.space_id) })));
      const out = rows.filter(hit);
      return json(route, (r.headers().accept || '').includes('vnd.pgrst.object') ? out[0] ?? null : out);
    }
    if (r.method() === 'POST' && net.refuses && table === 'space_members') return json(route, { code: 'P0001', message: 'This space is full' }, 400);
    if (r.method() === 'POST') { for (const row of [body].flat()) { const i = rows.findIndex((x) => x.id === row.id); if (i < 0) rows.push({ created_at: new Date().toISOString(), user_id: null, role: 'member', ...row }); else rows[i] = { ...rows[i], ...row }; } return json(route, null, 201); }
    const f = rows.filter(hit);
    if (r.method() === 'PATCH') f.forEach((x) => Object.assign(x, body));
    if (r.method() === 'DELETE') db[table] = rows.filter((x) => !f.includes(x));
    return json(route, f);
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, db, made, claimed, net };
}
const shot = async (p, name) => { if (SHOTS) { await p.locator('.launch').waitFor({ state: 'hidden' }); await p.waitForTimeout(700); await p.screenshot({ path: path.join(SHOTS, `invite-${name}.png`) }); } };
const TAB = `/app/space?id=${HOME}&tab=people`;
const sheet = (p, who = 'Robin', lang = 'en') => p.getByRole('dialog', { name: say(lang, 'Invite {name}', { name: who }), exact: true });
const row = (p, who) => p.locator('.people-list li').filter({ hasText: who });
const shared = (p) => p.evaluate(() => window.__shared);

async function previews(b) {
  const req = (await b.newContext()).request;
  for (const l of ['en', 'cs', 'pl', 'uk', 'bg']) {
    const at = l === 'en' ? '/app/join' : `/app/join/${l}`, picture = `/og/invite${l === 'en' ? '' : `-${l}`}.png`;
    const res = await req.get(B + at), html = await res.text(), title = say(l, 'You’re invited to plan together');
    ok(res.status() === 200 && html.includes(`<meta property="og:title" content="${title}"/>`) && html.includes(picture) && !/<title>[^<]*Today/.test(html), `${at} previews as “${title}”, with its picture`);
    const img = await req.get(B + picture);
    ok(img.status() === 200 && (await img.body()).length < 300_000, `${picture} is there, and small enough for a messenger`);
  }
}

async function send(b) {
  const { ctx, p, made, db } = await phone(b);
  await p.goto(B + TAB);
  await row(p, 'Robin').getByText('Not joined yet').waitFor();
  ok(await p.getByRole('button', { name: /^Invite/ }).count() === 1 && await p.getByRole('textbox').count() === 1, 'one way to invite beside the name, and one field to add somebody');
  ok(!made.length, 'no link is made before anybody asks for one');
  await shot(p, 'people');
  await p.evaluate(() => { window.__share = 'AbortError'; });
  await p.getByRole('button', { name: 'Invite Robin', exact: true }).click();
  const s = sheet(p);
  await s.getByText('For Robin').waitFor();
  ok(await s.getByRole('heading', { name: 'Join “Couple”' }).isVisible() && await s.getByText('From Alex').isVisible() && await s.getByText('For Robin').isVisible(), 'the invitation: what for, from whom, for whom');
  const go = s.getByRole('button', { name: 'Send invite' });
  await p.waitForFunction((el) => el.getAttribute('aria-disabled') !== 'true' && !el.disabled, await go.elementHandle());
  await shot(p, 'sheet');
  await go.click();
  await p.waitForTimeout(400);
  ok(await s.isVisible() && await p.getByText('Invite sent').count() === 0, 'share sheet closed without sending: it stays open and says nothing about sent');
  await p.evaluate(() => { window.__share = 'takes'; });
  await go.click();
  await s.waitFor({ state: 'detached' });
  const [d] = await shared(p);
  ok(d.title === 'Invitation to “Couple”' && d.text === 'Robin, I’m inviting you to our space “Couple” on WeCanWhen.', `the message is what somebody would write themselves (${d.text})`);
  const u = new URL(d.url), h = new URLSearchParams(u.hash.slice(1));
  ok(u.pathname === '/app/join' && !u.search && [h.get('t'), h.get('n'), h.get('by'), h.get('to')].join() === 'tok-1,Couple,Alex,Robin', 'the link: names and token after the #, where no server sees them');
  await row(p, 'Robin').getByText('Invite sent', { exact: true }).waitFor();
  ok(await p.getByText('Invite sent. You’ll see when Robin joins.').first().isVisible(), 'then it says sent, and the name’s own row says it too');
  await shot(p, 'sent');
  const again = p.getByRole('button', { name: 'Send again to Robin', exact: true });
  ok(await again.textContent() === 'Send again' && await p.getByRole('button', { name: /^Invite/ }).count() === 0, 'and its button offers to send it again');
  await again.click();
  await sheet(p).getByRole('button', { name: 'Copy link' }).click();
  await sheet(p).getByRole('button', { name: 'Copied' }).waitFor();
  const [next] = await p.evaluate(() => window.__copied);
  ok(new URL(next).hash.startsWith('#t=tok-2&') && made.length === 2, 'sent again it is a new link: the first may have been used up by somebody else in the chat');
  await sheet(p).getByText('Copied. Paste it in your chat.').waitFor();
  await p.reload();
  await row(p, 'Robin').getByText('Invite sent', { exact: true }).waitFor();
  ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('tok-1'), 'still sent after opening the app again; the link itself isn’t kept');
  // Robin joins while the invitation is open once more: there is nothing left to send.
  await again.click();
  await sheet(p).waitFor();
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await sheet(p).waitFor({ state: 'detached' });
  await again.click();
  await p.waitForTimeout(500);
  ok(made.length === 3, 'opened and closed without sending: no link more');
  db.space_members.find((m) => m.display_name === 'Robin').user_id = SAM;
  await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); });
  await sheet(p).waitFor({ state: 'detached' });
  ok(await row(p, 'Robin').getByText('Member', { exact: true }).isVisible() && await p.getByRole('button', { name: /Robin$/ }).filter({ hasText: /Invite|Send/ }).count() === 0, 'Robin has joined: the invitation closes, and nothing offers to invite Robin again');
  await ctx.close();
}

async function add(b) {
  const { ctx, p, db, made, net } = await phone(b, { people: [], colorScheme: 'dark' });
  await p.goto(B + TAB);
  const field = p.getByRole('textbox', { name: 'Add a person' });
  await field.waitFor();
  ok(await p.getByText('Next, you send them an invite.').isVisible(), 'adding somebody says what comes of it');
  net.fails = true;
  await field.fill('Noor');
  await field.press('Enter');
  const s = sheet(p, 'Noor');
  await s.getByText('This space is archived.').first().waitFor();
  ok(await s.getByRole('button', { name: 'Send invite' }).count() === 0, 'no link: it says why, and there is nothing to send');
  net.fails = false;
  await s.getByRole('button', { name: 'Try again' }).click();
  await s.getByRole('button', { name: 'Send invite' }).click();
  await s.waitFor({ state: 'detached' });
  const noor = db.space_members.find((m) => m.display_name === 'Noor');
  ok(noor && made.join() === noor.id && new URL((await shared(p))[0].url).hash.includes('to=Noor'), 'the new name is in the account, and the link is for that name');
  await shot(p, 'added');
  await ctx.close();
}

async function noShare(b) {
  const { ctx, p } = await phone(b, { share: 'none', people: ['Robin', 'Kai'] });
  await p.goto(B + TAB);
  await p.getByRole('button', { name: 'Invite Kai', exact: true }).click();
  const s = sheet(p, 'Kai');
  await s.getByRole('button', { name: 'Copy link' }).click();
  await s.getByRole('button', { name: 'Copied' }).waitFor();
  ok(await s.getByRole('button', { name: 'Send invite' }).count() === 0 && new URL((await p.evaluate(() => window.__copied))[0]).hash.includes('to=Kai'), 'a browser that can’t share copies the link');
  await p.evaluate(() => { window.__noCopy = true; });
  await s.getByRole('button', { name: 'Copy link' }).click();
  ok((await s.getByRole('textbox', { name: 'Invite link' }).inputValue()).includes('#t=tok-1'), 'and where copying is blocked too, the link is there to press and hold');
  await s.getByRole('button', { name: 'Close' }).click();
  await s.waitFor({ state: 'detached' });
  ok(await row(p, 'Kai').getByText('Not joined yet').isVisible(), 'copied isn’t sent: the row doesn’t say it is');
  await ctx.close();
}

async function elsewhere(b) {
  const { ctx, p } = await phone(b);
  await p.goto(B + '/app');
  await p.getByTestId('invite-first').getByRole('button', { name: 'Invite', exact: true }).click();
  await sheet(p).getByRole('button', { name: 'Send invite' }).click();
  await sheet(p).waitFor({ state: 'detached' });
  await p.getByTestId('invite-first').getByRole('button', { name: 'Send again', exact: true }).waitFor();
  ok((await shared(p)).length === 1 && await p.getByTestId('invite-first').isVisible(), 'Today sends the same invitation, without going anywhere');
  await p.goto(B + day);
  await p.getByText('Dinner').first().click();
  await p.getByRole('listitem').filter({ hasText: 'Robin' }).getByText('Invite sent').waitFor();
  await p.getByRole('button', { name: 'Send again to Robin', exact: true }).click();
  await sheet(p).getByRole('heading', { name: 'Join “Couple”' }).waitFor();
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await sheet(p).waitFor({ state: 'detached' });
  ok(await p.getByTestId('my-answer').isVisible(), 'so does a plan, and it is still open underneath');
  await ctx.close();
  // Sam runs this one: inviting is Sam's to do.
  const guest = await phone(b, { owner: SAM });
  await guest.p.goto(B + TAB);
  await row(guest.p, 'Robin').getByText('Not joined yet').waitFor();
  ok(await guest.p.getByRole('button', { name: /^Invite/ }).count() === 0 && await guest.p.getByRole('textbox', { name: 'Add a person' }).count() === 0, 'in somebody else’s space there is nothing to invite with');
  await guest.ctx.close();
}

/** What can go wrong, on slow and broken connections. Each waits on its own phone. */
async function trouble(b) {
  await Promise.all([
    (async () => { // the app has only just opened, and the session is being renewed: a tap is faster
      const { ctx, p } = await phone(b, { expired: true });
      await p.goto(B + '/app');
      await p.getByTestId('invite-first').getByRole('button', { name: 'Invite', exact: true }).click();
      await sheet(p).getByRole('button', { name: 'Send invite' }).click({ timeout: 15000 });
      await sheet(p).waitFor({ state: 'detached' });
      ok((await shared(p)).length === 1, 'tapped while the sign-in is still being renewed: it waits, and sends');
      await ctx.close();
    })(),
    (async () => { // no connection
      const { ctx, p, net } = await phone(b);
      await p.goto(B + TAB);
      net.gone = true;
      await p.getByRole('button', { name: 'Invite Robin', exact: true }).click();
      await sheet(p).getByText('Couldn’t create an invite link. Check your connection.').first().waitFor();
      net.gone = false;
      await sheet(p).getByRole('button', { name: 'Try again' }).click();
      await sheet(p).getByRole('button', { name: 'Send invite' }).click();
      await sheet(p).waitFor({ state: 'detached' });
      ok((await shared(p)).length === 1, 'no connection: it says so in plain words, and goes on after');
      await ctx.close();
    })(),
    (async () => { // no answer at all
      const { ctx, p, net } = await phone(b);
      await p.goto(B + TAB);
      net.silent = true;
      await p.getByRole('button', { name: 'Invite Robin', exact: true }).click();
      await sheet(p).getByRole('button', { name: 'Try again' }).waitFor({ timeout: 20000 });
      ok(true, 'no answer at all: after a while it offers to try again');
      await ctx.close();
    })(),
    (async () => { // signed out, while something still waits to go up: the account's copy stays on the phone
      const { ctx, p, net } = await phone(b);
      await ctx.addInitScript(() => { if (localStorage.getItem('e2e-out')) localStorage.removeItem('wcw-auth'); });
      net.refuses = true;
      await p.goto(B + TAB);
      await p.getByRole('textbox', { name: 'Add a person' }).fill('Noor');
      await p.keyboard.press('Enter');
      await sheet(p, 'Noor').waitFor();
      await p.waitForTimeout(1500);
      await p.evaluate(() => localStorage.setItem('e2e-out', '1'));
      await p.goto(B + TAB);
      await p.getByRole('button', { name: 'Invite Robin', exact: true }).click();
      const go = sheet(p).getByRole('link', { name: 'Sign in' }).or(sheet(p).getByRole('button', { name: 'Sign in' }));
      await go.click();
      await p.waitForURL(/app\/you/);
      ok(true, 'signed out: it leads to the sign-in');
      await ctx.close();
    })(),
    (async () => { // somebody who deleted their account
      const { ctx, p } = await phone(b, { people: ['Former member'] });
      await p.goto(B + TAB);
      await p.getByRole('button', { name: 'Invite Former member', exact: true }).click();
      const s = p.getByRole('dialog', { name: 'Invite', exact: true });
      await s.getByRole('button', { name: 'Send invite' }).click();
      await s.waitFor({ state: 'detached' });
      const [d] = await shared(p);
      ok(d.text === 'I’m inviting you to our space “Couple” on WeCanWhen.' && !d.url.includes('to='), 'somebody whose account is gone can be asked back, without that name');
      await ctx.close();
    })(),
    ...['light', 'dark'].map(async (colorScheme) => { // an email address typed as a name
      const who = 'aleksandra.nowakowska@example.com', { ctx, p } = await phone(b, { people: [who], colorScheme, viewport: { width: 320, height: 568 } });
      await p.goto(B + TAB);
      const bad = [];
      await p.getByRole('button', { name: `Invite ${who}`, exact: true }).waitFor();
      bad.push(...await fits(p, p.locator('.people-list')));
      await shot(p, `long-list-${colorScheme}`);
      await p.getByRole('button', { name: `Invite ${who}`, exact: true }).click();
      const s = sheet(p, who);
      await s.getByText(`For ${who}`).waitFor();
      await p.waitForTimeout(700);
      bad.push(...await fits(p, s));
      const x = await s.getByRole('button', { name: 'Close' }).boundingBox();
      if (x.x + x.width > 320) bad.push('the X is off the screen');
      await shot(p, `long-sheet-${colorScheme}`);
      ok(!bad.length, `a very long name breaks and pushes nothing off a small phone, ${colorScheme} ${bad.join(' | ')}`);
      await ctx.close();
    }),
  ]);
}

/** The link itself: opened by its sender, by whoever it is for, and once more after that. */
async function link(b) {
  // Alex looks at what went out. It works once, so it mustn't be used up by that.
  const mine = await phone(b);
  const at = B + '/app/join#t=tok-9&n=Couple&by=Alex&to=Robin';
  await mine.p.goto(at);
  await mine.p.getByRole('heading', { name: 'You’re already in this space' }).waitFor();
  ok(await mine.p.getByRole('button', { name: 'Join space' }).count() === 0 && !mine.claimed.length, 'its sender opens it: it says whose it is, and isn’t used up');
  await shot(mine.p, 'own');
  await mine.p.getByRole('link', { name: 'Open the space' }).or(mine.p.getByRole('button', { name: 'Open the space' })).click();
  await mine.p.waitForURL(/app\/space\?id=/);
  await mine.ctx.close();
  // Alex is the one invited here: to Sam's space, with an account already.
  const guest = await phone(b, { owner: SAM });
  await guest.p.goto(B + '/app/join#t=tok-8&n=Couple&by=Sam&to=Robin');
  await guest.p.getByRole('heading', { name: 'You’re already in this space' }).waitFor();
  await guest.p.goto(B + '/app');
  await guest.p.goto(B + '/app/join/cs#t=used&n=Trip&by=Sam&to=Alex');
  await guest.p.getByRole('button', { name: 'Join space' }).click();
  await guest.p.getByRole('heading', { name: 'This link no longer works' }).waitFor();
  ok(await guest.p.locator('main').getByText('Ask the person who invited you for a new link.').first().isVisible() && await guest.p.getByRole('button', { name: 'Join space' }).count() === 0, 'a link that is used up says so, and what to do');
  await shot(guest.p, 'dead');
  await guest.p.goto(B + '/app');
  await guest.p.goto(B + '/app/join#t=good&n=Couple&by=Sam&to=Alex');
  await guest.p.getByRole('button', { name: 'Join space' }).click();
  await guest.p.waitForURL(/app\/space\?id=/);
  await guest.p.goto(B + '/app');
  await guest.p.goto(B + '/app/join#t=good&n=Couple&by=Sam&to=Alex');
  await guest.p.waitForURL(/app\/space\?id=/);
  ok(guest.claimed.join() === 'used,good', 'joined: the link in the chat opens the space from then on');
  await guest.ctx.close();
  // Without a name in the link, or without anything.
  const bare = await phone(b, { signedIn: false });
  await bare.p.goto(B + '/app/join#t=tok-1');
  await bare.p.getByRole('heading', { level: 1, name: 'Join a shared space' }).waitFor();
  ok(await bare.p.getByText(/^From/).count() === 0 && await bare.p.getByText('Your personal space stays private.').isVisible() && await bare.p.getByRole('link', { name: 'Privacy Policy' }).isVisible(), 'a link from before still opens; what joining means stands beside the form');
  await bare.p.goto(B + '/app/join');
  await bare.p.evaluate(() => sessionStorage.clear());
  await bare.p.reload();
  await bare.p.getByRole('heading', { level: 1, name: 'This invite link is incomplete' }).waitFor();
  ok(await bare.p.getByRole('heading', { name: 'Join a shared space' }).count() === 0, 'half a link invites to nothing');
  await bare.ctx.close();
}

/** Nothing sticks out, nothing is cut, and the button is on the screen. */
const fits = (p, el) => el.evaluate((root) => {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways');
  for (const x of root.querySelectorAll('button, h1, h2, h3, span, p, a')) {
    const r = x.getBoundingClientRect(), c = getComputedStyle(x);
    if (r.width < 2 || !x.textContent.trim() || x.closest('.sr-only, .astryx-item-swipe-panel, [aria-hidden=true]')) continue;
    if (r.right > innerWidth + 0.5 || r.left < -0.5) out.push(`off the side: ${x.textContent.trim().slice(0, 40)}`);
    if (c.overflow !== 'visible' && c.textOverflow === 'ellipsis' && x.scrollWidth > x.clientWidth + 1) out.push(`cut: ${x.textContent.trim().slice(0, 40)}`);
  }
  return out;
});
async function small(b, lang) {
  const dark = lang === 'cs' || lang === 'uk';
  const { ctx, p } = await phone(b, { lang, viewport: { width: 320, height: 568 }, colorScheme: dark ? 'dark' : 'light', people: ['Aleksandra'] });
  await p.goto(B + TAB);
  const open = p.getByRole('button', { name: say(lang, 'Invite {name}', { name: 'Aleksandra' }), exact: true });
  await open.waitFor();
  const bad = (await fits(p, p.locator('.people-list'))).map((x) => `people ${x}`);
  await open.click();
  const s = sheet(p, 'Aleksandra', lang), go = s.getByRole('button', { name: say(lang, 'Send invite') });
  await go.waitFor();
  await p.waitForTimeout(700);
  bad.push(...(await fits(p, s)).map((x) => `sheet ${x}`));
  const box = await go.boundingBox();
  if (box.y + box.height > 568) bad.push(`send is below the screen (${Math.round(box.y + box.height)})`);
  await shot(p, `320-${lang}`);
  await go.click();
  await s.waitFor({ state: 'detached' });
  const { url } = (await shared(p))[0], own = say(lang, 'Couple');
  if (new URL(url).pathname !== (lang === 'en' ? '/app/join' : `/app/join/${lang}`)) bad.push(`address ${url}`);
  await row(p, 'Aleksandra').getByText(say(lang, 'Invite sent'), { exact: true }).waitFor();
  bad.push(...(await fits(p, p.locator('.people-list'))).map((x) => `sent ${x}`));
  await ctx.close();
  // Whoever gets it: a phone that has never been here, in its own language.
  const to = await phone(b, { signedIn: false, lang, viewport: { width: 320, height: 568 }, colorScheme: dark ? 'light' : 'dark' });
  await to.p.goto(url);
  await to.p.getByRole('heading', { level: 1, name: say(lang, 'Join “{space}”', { space: own }) }).waitFor();
  for (const t of [say(lang, 'From {from}', { from: 'Alex' }), say(lang, 'For {name}', { name: 'Aleksandra' })]) if (!(await to.p.getByText(t, { exact: true }).isVisible())) bad.push(`join page misses “${t}”`);
  if (await to.p.evaluate(() => location.hash)) bad.push('the token stays in the address bar');
  bad.push(...(await fits(to.p, to.p.locator('main'))).map((x) => `join ${x}`));
  await shot(to.p, `join-320-${lang}`);
  await to.ctx.close();
  ok(!bad.length, `320 px, ${lang}: the list, the invitation and the page it opens, all of it readable ${bad.join(' | ')}`);
}

(async () => {
  const b = await chromium.launch(WIDEST);
  // Each on a phone of its own, so they can run side by side.
  await Promise.all([previews(b), send(b), add(b), noShare(b), elsewhere(b), link(b)]);
  await trouble(b);
  await Promise.all(['en', 'cs', 'pl', 'uk', 'bg'].map((l) => small(b, l)));
  ok(!errors.length, `no page errors ${errors.join('; ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
