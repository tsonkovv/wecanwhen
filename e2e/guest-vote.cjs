// Voting from a link (WCW-153). In the app: an open poll has "Invite to vote", which
// draws the poll as a card and gets its link; votes from the link show on the poll.
// On /vote: a guest ticks answers, types a name and votes with no app and no account,
// comes back and sees the vote, changes it. Run against a build made with
// NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co and any publishable key.
// Supabase is intercepted with fictional data. SHOTS=dir keeps screenshots.
const { chromium, devices } = require('playwright');
const path = require('path');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SHOTS;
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
const J = '00000000-0000-4000-8000-000000000002'; // Jamie
const FLAT = '00000000-0000-4000-8000-0000000000a1';
const M_ME = '00000000-0000-4000-8000-0000000000b1';
const M_J = '00000000-0000-4000-8000-0000000000b2';
const POLL = '00000000-0000-4000-8000-0000000000e1';
const O1 = '00000000-0000-4000-8000-0000000000f1';
const O2 = '00000000-0000-4000-8000-0000000000f2';
const TOKEN = 'Fict1onalTokenXYZ_-abc';

(async () => {
  const b = await chromium.launch();
  const cors = { 'access-control-allow-origin': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: body === undefined ? '' : JSON.stringify(body) });
  const preflight = (route) => route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });

  /* ---------------- 1. In the app: Invite to vote, guest votes show ---------------- */
  {
    const ctx = await quiet(b, { ...devices['iPhone 13'], acceptDownloads: true });
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T10:00:00Z' };
    const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, role: 'authenticated', exp, email: user.email })}.sig`;
    const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user };
    await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('wcw-auth', s); } }, JSON.stringify(session));
    const rows = {
      profiles: { id: U, display_name: 'Pat', currency: 'EUR' },
      spaces: [{ id: FLAT, name: 'Flat', kind: 'friends', owner_id: U, created_at: '2026-12-01T10:00:00Z' }],
      space_members: [
        { id: M_ME, space_id: FLAT, user_id: U, display_name: 'Pat', role: 'owner' },
        { id: M_J, space_id: FLAT, user_id: J, display_name: 'Jamie', role: 'member' },
      ],
      polls: [{ id: POLL, space_id: FLAT, question: 'Where for the weekend?', closes_on: null, confirmed_option_id: null, event_id: null, created_at: '2026-12-17T10:00:00Z' }],
      poll_options: [
        { id: O1, space_id: FLAT, poll_id: POLL, label: 'Lake cabin', starts_at: null, ends_at: null, position: 0 },
        { id: O2, space_id: FLAT, poll_id: POLL, label: 'Hills hike', starts_at: null, ends_at: null, position: 1 },
      ],
      poll_votes: [{ space_id: FLAT, option_id: O1, member_id: M_J }],
      poll_guest_votes: [{ space_id: FLAT, option_id: O1, guest_key: '00000000-0000-4000-8000-00000000aaa1', name: 'Mia' }],
    };
    const writes = [];
    let linkAsked = 0;
    let turnedOff = false;
    await ctx.route(`${SB}/**`, async (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS') return preflight(route);
      const url = new URL(r.url());
      const p = url.pathname;
      if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(route, user) : json(route, {}, 404);
      if (p === '/rest/v1/rpc/poll_link') {
        linkAsked++;
        ok(JSON.parse(r.postData() || '{}').p_poll === POLL, 'the link is asked for this poll');
        return json(route, TOKEN);
      }
      if (p.startsWith('/rest/v1/rpc/')) return json(route, { message: 'unknown rpc' }, 404);
      if (p.startsWith('/rest/v1/')) {
        const table = p.split('/').pop();
        if (r.method() !== 'GET') {
          writes.push({ table, method: r.method(), body: r.postData() });
          if (table === 'poll_links' && r.method() === 'PATCH') turnedOff = true;
          return json(route, []);
        }
        const data = rows[table];
        if (table === 'profiles') return json(route, (r.headers()['accept'] || '').includes('vnd.pgrst.object') ? data : [data]);
        return json(route, data ?? []);
      }
      if (p.startsWith('/realtime/')) return route.abort();
      return json(route, {}, 404);
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${B}/app/space?id=${FLAT}&tab=polls`, { waitUntil: 'networkidle' });
    const card = page.locator('.ic').filter({ hasText: 'Where for the weekend?' }).first();
    await until(async () => (await card.count()) === 1, 'the poll shows in the space');
    await until(async () => (await card.getByText(/Jamie, Mia|Mia, Jamie/).count()) >= 1, 'a vote from the link shows by name beside members’ votes');
    ok(await card.getByText('2', { exact: true }).count() >= 1, 'the link vote counts');
    const invite = card.getByRole('button', { name: 'Invite to vote' });
    ok(await invite.isVisible(), 'an open poll shows Invite to vote');
    if (SHOTS) { await page.waitForTimeout(3000); await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, 'app-poll-invite.png') }); }
    await invite.click();
    const sheet = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Invite to vote' }) });
    await sheet.waitFor();
    await until(async () => (await sheet.locator('.poll-card-preview img').count()) === 1, 'the poll is drawn as a card');
    await until(async () => (await sheet.getByText(`/vote#${TOKEN}`).count()) === 1, 'the vote link shows');
    ok(linkAsked >= 1, 'the link comes from the database');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'app-invite-sheet.png') });
    const dl = page.waitForEvent('download');
    await sheet.getByRole('button', { name: 'Share', exact: true }).click();
    const file = await dl;
    ok(file.suggestedFilename() === 'Where for the weekend.png', `with no share sheet (computer) the card downloads, named after the question (${file.suggestedFilename()})`);
    await until(async () => (await page.getByText(/Picture saved and link copied/).count()) >= 1, 'and the link is copied to paste beside it');
    // the guest's vote never goes back up as a member's vote
    await page.waitForTimeout(800);
    ok(!writes.some((w) => w.table === 'poll_votes' && /guest:/.test(w.body || '')), 'votes from the link are never uploaded as members’ votes');
    await invite.click();
    await sheet.waitFor();
    await sheet.getByRole('button', { name: 'Turn off this link' }).click();
    await until(async () => turnedOff, 'Turn off this link turns it off');
    ok(errors.length === 0, 'no page errors in the app' + (errors.length ? `: ${errors.join(' | ')}` : ''));
    await ctx.close();
  }

  /* ---------------- 2. On /vote: a guest votes by name ---------------- */
  {
    const ctx = await quiet(b, { ...devices['iPhone SE'] });
    const votes = [];
    const poll = () => ({
      question: 'Where for the weekend?', space: 'Flat', closes_on: null, open: true, hidden: false, decided: null,
      options: [
        { id: O1, label: 'Lake cabin', start: null, end: null, votes: 2 + votes.filter((v) => v.p_options.includes(O1)).length, names: ['Jamie', 'Mia'] },
        { id: O2, label: 'Hills hike', start: null, end: null, votes: votes.filter((v) => v.p_options.includes(O2)).length, names: [] },
      ],
    });
    let turnedOff = false, sent = 0, asked = 0, next = null;
    await ctx.route(`${SB}/**`, async (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS') return preflight(route);
      const p = new URL(r.url()).pathname;
      const body = JSON.parse(r.postData() || '{}');
      if (p === '/rest/v1/rpc/guest_poll') asked = Date.now();
      if (p === '/rest/v1/rpc/guest_poll') {
        const now = turnedOff || body.p_token !== TOKEN ? null : poll(), { late = 0, fails = false } = next ?? {};
        next = null;
        if (late) await new Promise((r) => setTimeout(r, late));
        return (fails ? json(route, { message: 'no answer' }, 500) : json(route, now)).catch(() => undefined); // the page may have dropped it
      }
      if (p === '/rest/v1/rpc/guest_poll_vote') {
        sent++;
        ok(r.headers()['authorization'] === undefined && !r.headers()['cookie'], 'a vote is sent with no sign-in and no cookies');
        if (body.p_name.toLowerCase() === 'jamie') return json(route, { message: 'Someone in this group already uses that name. Add your surname or an initial.' }, 400);
        for (let i = votes.length - 1; i >= 0; i--) if (votes[i].p_key === body.p_key) votes.splice(i, 1);
        votes.push(body);
        return json(route, body.p_name);
      }
      return json(route, {}, 404);
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${B}/vote#${TOKEN}`);
    await page.getByRole('heading', { name: 'Where for the weekend?' }).waitFor();
    ok(await page.getByText('From Flat').isVisible(), 'the guest sees which group asks');
    ok(await page.getByText('Jamie, Mia').isVisible(), 'and who voted for what');
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(width <= 320, `the page fits a 320 px phone (scroll width ${width})`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vote-open.png') });

    // Turned sideways, or translated by the browser (it wraps every text in elements of its own): the button stands still and the page lives (WCW-255).
    const other = await ctx.newPage();
    other.on('pageerror', (e) => errors.push('translated: ' + e.message));
    await other.goto(page.url());
    await other.getByRole('checkbox', { name: /Hills hike/ }).check();
    await other.evaluate(() => { window.__slid = 0; new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((e) => { if (e.className === 'morph-over') window.__slid++; }))).observe(document.body, { childList: true, subtree: true }); });
    await other.setViewportSize({ width: 660, height: 320 });
    await other.getByRole('checkbox', { name: /Hills hike/ }).uncheck();
    ok((await other.evaluate(() => window.__slid)) === 0, 'after turning the phone the words on the button stay where they are');
    await other.evaluate(() => {
      const walk = document.createTreeWalker(document.querySelector('form'), NodeFilter.SHOW_TEXT), all = [];
      while (walk.nextNode()) all.push(walk.currentNode);
      for (const t of all) { const a = document.createElement('font'), b = document.createElement('font'); t.replaceWith(a); a.append(b); b.append(t); }
    });
    await other.getByRole('checkbox', { name: /Hills hike/ }).check();
    await other.locator('.ft-field input').fill('Sam');
    ok(await other.getByRole('checkbox', { name: /Hills hike/ }).isChecked() && await other.locator('button[type=submit]').isVisible(), 'a page translated by the browser can still be voted on');
    await other.close();

    await page.getByRole('button', { name: 'Vote', exact: true }).click();
    ok(await page.getByRole('alert').filter({ hasText: 'Type your name' }).isVisible(), 'a name is asked for');
    await page.getByLabel('Your name').fill('Jamie');
    await page.getByRole('button', { name: 'Vote', exact: true }).click();
    ok(await page.getByRole('alert').filter({ hasText: 'Tick at least one answer' }).isVisible(), 'and at least one answer');
    await page.getByRole('checkbox', { name: /Hills hike/ }).check();
    await page.getByRole('button', { name: 'Vote', exact: true }).click();
    await until(async () => (await page.getByRole('alert').filter({ hasText: 'already voted under that name' }).count()) === 1 || (await page.getByRole('alert').filter({ hasText: 'Add your surname' }).count()) === 1, 'an account-holder’s name is refused with a way out');
    // Sent with Enter from an answer: the answers stay as they are and keep the focus, also when the vote is refused (WCW-255).
    const hills = page.getByRole('checkbox', { name: /Hills hike/ });
    await hills.focus();
    await page.evaluate(() => { window.__lost = 0; document.addEventListener('focusout', () => { window.__lost++; }); });
    const again = page.waitForResponse((r) => /guest_poll_vote/.test(r.url()));
    await page.keyboard.press('Enter');
    await again;
    await page.locator('.gv-error').waitFor();
    ok(await hills.evaluate((e) => document.activeElement === e && window.__lost === 0 && e.checked), 'a refused vote leaves the focus on the answer');
    await page.getByLabel('Your name').fill('  Sam   K ');
    await page.getByRole('button', { name: 'Vote', exact: true }).click();
    await page.getByRole('button', { name: 'Voted', exact: true }).waitFor({ timeout: 4000 });
    await page.getByRole('button', { name: 'Voted', exact: true }).click(); // an impatient second tap
    await page.getByText('Thanks, Sam K. Your vote is in.').waitFor();
    ok(Date.now() - asked > 250, 'the new count is fetched while the button says so, not after');
    ok(sent === 3, 'the button says Voted first, and a second tap on it sends nothing');
    ok(votes.length === 1 && votes[0].p_name === 'Sam K' && votes[0].p_options.join() === O2, 'the vote is saved under the cleaned name');
    ok(await page.getByRole('heading', { name: 'Plan the next one yourself' }).isVisible(), 'after voting, a way to plan their own (the loop)');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'vote-done.png'), fullPage: true });

    await page.reload();
    await page.getByText('Thanks, Sam K. Your vote is in.').waitFor();
    ok(await page.getByRole('checkbox', { name: /Hills hike/ }).isChecked(), 'coming back shows their vote');
    await page.getByRole('button', { name: 'Change my vote' }).click();
    await page.getByRole('checkbox', { name: /Lake cabin/ }).check();
    await page.getByRole('button', { name: 'Save my vote' }).click();
    await page.getByText('Thanks, Sam K. Your vote is in.').waitFor();
    ok(votes.length === 1 && votes[0].p_options.length === 2, 'changing the vote replaces it (same browser key)');
    // The count of one vote comes after the vote was changed again, or doesn't come at all: the newest one stays (WCW-255).
    const lake = page.locator('.gv-count').first();
    const change = async (count) => {
      await page.getByRole('button', { name: 'Change my vote' }).click();
      await page.getByRole('checkbox', { name: /Lake cabin/ }).click();
      next = count;
      await page.getByRole('button', { name: 'Save my vote' }).click();
      await page.getByText('Thanks, Sam K. Your vote is in.').waitFor();
    };
    await until(async () => (await lake.innerText()) === '3', 'both answers count');
    await change({ late: 3000 }); // without Lake cabin
    await change(null); // and with it again
    await page.waitForTimeout(3000);
    ok(await lake.innerText() === '3', 'a count that comes late doesn’t take the place of a newer one');
    await change({ fails: true });
    await page.waitForTimeout(300);
    ok(await page.getByText('Thanks, Sam K. Your vote is in.').isVisible() && await lake.isVisible(), 'a count that doesn’t come leaves the poll and the thanks');

    turnedOff = true;
    await page.reload();
    await page.getByRole('heading', { name: /isn’t open to the link any more/ }).waitFor();
    ok(true, 'a turned-off link says so');
    await page.goto(`${B}/vote#short`);
    await page.getByRole('heading', { name: 'This link looks damaged' }).waitFor();
    ok(true, 'a cut link says so');

    // Czech on the guest page
    await page.evaluate(() => localStorage.setItem('wcw-prefs', JSON.stringify({ ...(JSON.parse(localStorage.getItem('wcw-prefs') || '{}')), language: 'cs' })));
    turnedOff = false;
    await page.goto(`${B}/vote#${TOKEN}`);
    await page.reload(); // only the #fragment changed: load the page again so it reads the language
    await until(async () => (await page.getByText('Od skupiny Flat').count()) === 1, 'the guest page speaks the chosen language');
    const w2 = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(w2 <= 320, `Czech fits 320 px too (${w2})`);
    ok(errors.length === 0, 'no page errors on /vote' + (errors.length ? `: ${errors.join(' | ')}` : ''));
    await ctx.close();
  }
  await b.close();
  console.log('✓ guest voting e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
