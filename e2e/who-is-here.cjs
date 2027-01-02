// Who is really here (WCW-252): a name you typed is not a person who joined, and somebody who has joined
// speaks for themselves. A new couple's Today waits with what needs two people; days, votes and answers of
// somebody with an account can't be filled in here (the server refuses them, and on one phone alone they were
// time together that isn't there): the app says so and offers to ask them.
//   BASE_URL=http://localhost:3000 node e2e/who-is-here.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
/** An English text of the app in this language. */
const say = (lang, key) => (lang === 'en' ? key : JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${lang}.json`), 'utf8'))[key]);
const HOUR = 3_600_000;
const at = (days, h) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.getTime(); };
const TOMAS = '00000000-0000-4000-8000-0000000000a1';
const free = (memberId, days, from = 18) => ({ id: `${memberId}-${days}-${from}`, spaceId: 'c', memberId, start: at(days, from), end: at(days, from) + 4 * HOUR, status: 'free' });
const state = (joined, more = {}) => ({
  v: 1, profile: { name: 'Alex', onboarded: true, currency: 'EUR' }, activeSpaceId: null,
  spaces: [
    { id: 'p', name: 'Personal', kind: 'personal', owner: 'me', createdAt: 1, members: [{ id: 'me', name: 'Alex' }] },
    { id: 'c', name: 'Couple', kind: 'couple', owner: 'me', createdAt: 2, members: [{ id: 'me', name: 'Alex' }, { id: TOMAS, name: 'Tomas', ...(joined ? { account: true } : {}) }] },
  ],
  events: [], tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [],
  availability: [free('me', -5), free('me', 1), free('me', 2)], ...more,
});

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => { if (!SHOTS) return; await p.waitForTimeout(2600); /* the launch hello lifts */ await p.screenshot({ path: path.join(SHOTS, `who-${name}.png`) }); };
  const seed = async (s, to = '/app', lang = 'en') => {
    await p.goto(B + '/privacy');
    await p.evaluate(([s, lang]) => { localStorage.setItem('wcw-data-v1', JSON.stringify(s)); localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang })); }, [s, lang]);
    await p.goto(B + to, { waitUntil: 'networkidle' });
    await p.locator('.nav').waitFor();
    await p.waitForTimeout(700);
  };
  const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
  const extras = async () => ({ tonight: await p.locator('.today-widget[data-widget="tonight"]').count(), days: await p.getByTestId('log-streak').count(), ideas: await p.getByTestId('remind-start').count() });

  // ---------- a new couple, the partner there by name only ----------
  await seed(state(false));
  const card = p.locator('.today-findtime');
  ok(await card.getByText('Tomas hasn’t marked any days yet').isVisible() && await card.getByRole('button').count() === 0, 'the free-time card says whose days are missing');
  let e = await extras();
  ok(!e.tonight && !e.days && !e.ideas, `Tonight, the days in a row and the reminder ideas wait until there is somebody (${JSON.stringify(e)})`);
  await shot('today-new');

  // ---------- he has joined, and hasn't marked anything ----------
  await seed(state(true));
  e = await extras();
  ok(e.tonight === 1 && e.ideas === 1 && !e.days, `somebody has joined: Tonight and the ideas are there, one day is no row yet (${JSON.stringify(e)})`);
  await shot('today-joined');
  await card.getByRole('button', { name: 'Nudge Tomas' }).click();
  await p.getByText('Nudge copied. Paste it into your chat.').last().waitFor();
  const said = await p.evaluate(() => navigator.clipboard.readText());
  ok(/^When are you free\? Mark your days in WeCanWhen/.test(said) && said.endsWith('/app/find-time') && new URL(p.url()).pathname === '/app', 'the card asks him for his days, and Today stays open');

  // ---------- tonight, for both of us ----------
  {
    const morning = new Date(); morning.setHours(10, 0, 0, 0);
    await p.clock.setFixedTime(morning);
    const mark = (memberId, from, to, status = 'free') => ({ id: `${memberId}${from}`, spaceId: 'c', memberId, start: at(0, from), end: at(0, to), status });
    const tonight = p.locator('.today-widget[data-widget="tonight"]');
    const says = async (availability) => {
      await seed(state(true, { availability }));
      return { text: (await tonight.innerText()).replace(/\s+/g, ' '), go: await tonight.locator('button, a').last().innerText() };
    };
    let t = await says([mark(TOMAS, 18, 22)]);
    ok(/Tomas is free tonight\./.test(t.text) && t.go === 'Mark free times', `only he has marked tonight: it says so, and the next step is mine (${t.text})`);
    t = await says([mark('me', 14, 23, 'busy'), mark(TOMAS, 18, 22)]);
    ok(/Tomas is free tonight\./.test(t.text) && t.go === 'Find time', `I work late: not everyone is free, and there is no "Plan tonight" (${t.text})`);
    t = await says([mark('me', 18, 22)]);
    ok(/You’re free tonight\. Nobody else has marked it free yet\./.test(t.text) && t.go === 'Find time', `only I have marked it: not "nobody has" (${t.text})`);
    t = await says([mark('me', 19, 23), mark(TOMAS, 18, 22)]);
    ok(/Everyone is free tonight\./.test(t.text) && t.go === 'Plan tonight', 'both of us: everyone is free');
    await tonight.getByRole('button', { name: 'Plan tonight' }).click();
    await p.getByRole('textbox', { name: 'What', exact: true }).first().fill('Dinner');
    await p.getByRole('button', { name: 'Add plan', exact: true }).last().click();
    await p.getByText('“Dinner” is in the calendar').first().waitFor();
    const made = (await stored()).events[0];
    ok(made.start === at(0, 19) && made.end === at(0, 21), 'and the plan stands in the hours we share');
    await p.clock.resume();
  }

  // ---------- his days are his ----------
  await p.goto(B + '/app/find-time', { waitUntil: 'networkidle' });
  ok(await p.getByText('Tap a square to say when you’re free or busy.').isVisible(), 'Find time asks for my days, not for his');
  await p.locator('.avail-cell[aria-label^="Tomas"]').nth(2).click();
  const day = p.getByTestId('their-day');
  await day.getByText('Only Tomas can mark these days').waitFor();
  await p.waitForTimeout(500);
  ok(await p.getByRole('button', { name: 'Free evening' }).count() === 0 && await p.getByRole('link', { name: /^Paint Tomas/ }).count() === 0 && await day.getByRole('button', { name: 'Nudge Tomas' }).isVisible(), 'Find time: his square says who can mark it, with the way to ask him, and nothing to fill in');
  await shot('find-time-sheet');
  await p.keyboard.press('Escape');
  await day.waitFor({ state: 'detached', timeout: 3000 });
  await p.locator('.avail-cell[aria-label^="You"]').nth(3).click();
  await p.getByRole('button', { name: 'Free evening' }).first().waitFor();
  ok(true, 'and mine opens as always');
  await p.keyboard.press('Escape');
  await p.goto(`${B}/app/paint?space=c&member=${TOMAS}`, { waitUntil: 'networkidle' });
  await p.getByTestId('their-days').getByText('Only Tomas can mark these days').waitFor();
  ok(await p.locator('.paint-grid').count() === 0 && await p.locator('.paint-dock').count() === 0, 'Paint: the same, without a month to paint on');
  await shot('paint');

  // Repeat last week: mine only, though his last week is known.
  const lastWeek = state(true, { availability: [free('me', -6), free('me', -5), free('me', -4), free(TOMAS, -6), free(TOMAS, -5), free(TOMAS, -4)] });
  await seed(lastWeek, '/app/find-time');
  await p.getByRole('button', { name: 'Repeat last week' }).click();
  await p.waitForTimeout(500);
  const now = (await stored()).availability;
  ok(now.filter((a) => a.memberId === TOMAS).length === 3 && now.filter((a) => a.memberId === 'me').length > 3, 'Repeat last week repeats mine, not his');

  // ---------- his vote and his answer are his ----------
  const poll = { id: 'q', spaceId: 'c', question: 'Where to?', createdAt: 1, options: [{ id: 'a', label: 'Ramen', votes: ['me'] }, { id: 'b', label: 'Pizza', votes: [TOMAS] }] };
  const plan = { id: 'e', spaceId: 'c', title: 'Dinner', start: at(3, 19), end: at(3, 21), allDay: false, rsvp: { [TOMAS]: 'maybe' } };
  for (const joined of [false, true]) {
    await seed(state(joined, { polls: [poll], events: [plan] }), '/app/space?id=c&tab=polls');
    await p.getByText('Where to?').first().waitFor();
    ok(!(await p.getByText('Voting as').count()), `a poll: nobody votes for somebody else, ${joined ? 'joined' : 'or for a name'} (WCW-256)`);
    const d = new Date(plan.start), pad = (n) => String(n).padStart(2, '0');
    await p.goto(`${B}/app/calendar?date=${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, { waitUntil: 'networkidle' });
    await p.getByText('Dinner').first().click();
    await p.getByRole('list', { name: 'Who’s in' }).waitFor();
    const his = p.getByRole('listitem').filter({ hasText: 'Tomas' });
    ok(!(await his.getByRole('button').count()) && await his.getByText('Maybe').isVisible(), `Who’s in: his answer to read, not to change, ${joined ? 'joined' : 'a name only'} (WCW-256)`);
    ok(await p.getByRole('button', { name: /: (Going|Maybe|Can’t)$/ }).count() === 3, 'and three buttons, for mine');
  }
  await p.waitForTimeout(500);
  await shot('whos-in');

  // ---------- small things on the way ----------
  await seed(state(true, { polls: [poll] }));
  ok(await p.getByRole('heading', { name: 'Polls to decide' }).isVisible() && await p.getByText('Waiting for your vote').count() === 0, 'a poll I voted in doesn’t wait for my vote');

  // A plan saved to the phone's calendar is a copy, and a deleted one is gone from his calendar too: both are said.
  const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const planDay = `/app/calendar?date=${iso(plan.start)}`;
  const menu = async (item) => { await p.getByRole('button', { name: 'More for Dinner' }).click(); await p.getByRole('menuitem', { name: item }).click(); };
  await seed(state(true, { events: [plan] }), planDay);
  const [file] = await Promise.all([p.waitForEvent('download'), menu(/Save to your calendar app|^Save$/)]);
  await p.getByText('Calendar file saved. It’s a copy: save it again if anything changes.').last().waitFor();
  ok(/\.ics$/.test(file.suggestedFilename()), 'a saved calendar file says that it is a copy');
  await menu(/^Delete/);
  await p.getByRole('button', { name: 'Tell them' }).click();
  await p.getByText('Copied. Paste it in your chat.').last().waitFor();
  ok(/^“Dinner” \(.+\) is off\.$/.test(await p.evaluate(() => navigator.clipboard.readText())), 'a deleted plan that he has too can be told');
  await seed(state(false, { events: [plan] }), planDay);
  await menu(/^Delete/);
  await p.getByRole('button', { name: 'Undo' }).last().waitFor();
  ok(await p.getByRole('button', { name: 'Tell them' }).count() === 0, 'with nobody else there it is Undo only');

  // ---------- 320 px, five languages ----------
  await p.setViewportSize({ width: 320, height: 640 });
  const bad = [];
  const check = async (lang, where, scope) => {
    const m = await p.evaluate((sel) => ({
      wide: document.documentElement.scrollWidth - innerWidth,
      cut: [...document.querySelectorAll(`${sel} span, ${sel} button, ${sel} a, ${sel} p, ${sel} h2`)].filter((x) => x.getClientRects().length && x.clientWidth > 1 && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== 'visible').map((x) => x.textContent.slice(0, 40)),
    }), scope);
    if (m.wide > 0 || m.cut.length) bad.push(`${lang} ${where} ${JSON.stringify(m)}`);
  };
  const decided = { id: 'd', spaceId: 'c', question: 'When?', createdAt: 1, confirmedOptionId: 'x', eventId: 'e', options: [{ id: 'x', label: 'Friday', votes: ['me', TOMAS], start: plan.start, end: plan.end }] };
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
    await seed(state(true, { events: [plan], polls: [decided] }), '/app/space?id=c&tab=polls', lang);
    await p.locator('main').getByText('When?').first().waitFor();
    await check(lang, 'decided poll', 'main');
    if (lang === 'en' || lang === 'bg') { await p.getByRole('button', { name: say(lang, 'Save to your calendar app') }).last().evaluate((el) => el.scrollIntoView({ block: 'center' })); await shot(`poll-${lang}-320`); }
    await p.goto(B + planDay, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: say(lang, 'More for {title}').replace('{title}', 'Dinner') }).click();
    await p.getByRole('menuitem').last().click();
    const buttons = ['Tell them', 'Undo'].map((k) => p.getByRole('button', { name: say(lang, k), exact: true }).last());
    await buttons[1].waitFor();
    await p.waitForTimeout(400);
    for (const x of buttons) {
      const m = await x.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, cut: [el, ...el.querySelectorAll('span')].some((y) => y.clientWidth > 1 && y.scrollWidth > y.clientWidth + 1) }; });
      if (m.left < 0 || m.right > 320 || m.cut) bad.push(`${lang} toast ${JSON.stringify(m)}`);
    }
    if (lang === 'uk') await shot(`toast-${lang}-320`);
    await seed(state(true), '/app', lang);
    await check(lang, 'today', '.today-findtime');
    if (lang === 'uk' || lang === 'bg') { await card.scrollIntoViewIfNeeded(); await shot(`today-${lang}-320`); }
    // The suggested plan says when, whole, and the plan's sheet its buttons; the space has one name (WCW-252).
    await check(lang, 'suggested plan', '.quick-ideas');
    await seed(state(false, { events: [{ ...plan, rsvp: { me: 'going', [TOMAS]: 'going' } }] }), planDay, lang);
    const couple = say(lang, 'Couple');
    if (!(await p.getByRole('listitem').filter({ hasText: 'Dinner' }).first().innerText()).includes(couple)) bad.push(`${lang} calendar row: not ${couple}`);
    await p.getByText('Dinner').first().click();
    await p.locator('.whosin-row').first().waitFor();
    await p.waitForTimeout(500);
    await check(lang, 'plan sheet', '.invite-card');
    const sheet = await p.locator('.whosin-row').first().evaluate((el) => { const d = el.closest('dialog, [role=dialog]'); return { text: d.textContent, out: [...d.querySelectorAll('button')].filter((x) => x.getClientRects().length && (x.getBoundingClientRect().right > innerWidth || [x, ...x.querySelectorAll('*')].some((y) => y.clientWidth > 1 && y.scrollWidth > y.clientWidth + 1))).map((x) => x.textContent) }; });
    if (sheet.out.length || !sheet.text.includes(couple)) bad.push(`${lang} plan sheet ${JSON.stringify(sheet)}`);
    if (lang === 'bg' || lang === 'pl') await shot(`plan-${lang}-320`);
    await seed(state(true), '/app/find-time', lang);
    await p.locator('.avail-row, [role=row]').last().locator('.avail-cell').nth(2).click();
    await p.getByTestId('their-day').waitFor();
    await p.waitForTimeout(500);
    await check(lang, 'find-time', '[data-testid=their-day]');
    if (lang === 'bg') await shot(`find-time-${lang}-320`);
    await p.goto(`${B}/app/paint?space=c&member=${TOMAS}`, { waitUntil: 'networkidle' });
    await p.getByTestId('their-days').waitFor();
    await check(lang, 'paint', '[data-testid=their-days]');
  }
  ok(!bad.length, `320 px in five languages: nothing cut ${bad.join(' | ')}`);
  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
