// WCW-247: the four critical findings of the mobile audit of 26 December 2026, as somebody meets them.
//   1. Time that is booked is not offered again: Find time, Calendar and the plan forms after a dinner, and a
//      plan over another one says so before it is saved.
//   2. Time that has passed can't be picked, isn't the best bet and doesn't go into a calendar, also when an
//      old link is opened later in the day or a tab stays open.
//   3. A look at another range (1 week, 2 weeks, Weekends) loses nothing that was marked, and a link holds only
//      its own days.
//   4. + on the calendar starts on the day in view, like the screen's own "Add plan", across a month too.
//   5. The plans you make and the clock reach every screen at once (WCW-251): Today, the Tonight card, the times
//      ticked for a poll, and a page that was left open until the evening or the next day.
//   6. What the last reading before the release found (WCW-253): + never lands on a day gone by, a tick for a poll stays
//      while you look at another week, and free time over several days is offered day by day.
//   What these say fits a 320 px phone in five languages.
//   BASE_URL=http://localhost:3000 node e2e/booked.cjs
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const DICT = { en: {} };
for (const l of ['cs', 'pl', 'uk', 'bg']) DICT[l] = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'));
let n = 0;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); n++; console.log('✓', m); };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// The audit's own moment: Saturday 26 December 2026, half past three in Prague.
const SAT = (time) => new Date(`2026-12-26T${time}:00+01:00`);
async function phone(b, { lang = 'en', width = 390, at = SAT('15:30'), ...more } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height: 780 }, locale: 'en-GB', ...more, timezoneId: 'Europe/Prague', acceptDownloads: true });
  await ctx.route(/supabase\.co|posthog\.com|stripe\.com/, (r) => r.abort());
  await ctx.addInitScript((lang) => { if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang })); }, lang);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(at);
  return { ctx, p, errors, t: (k) => DICT[lang][k] ?? k };
}
const button = (P, k) => P.p.getByRole('button', { name: P.t(k), exact: true });
/** With the two hours it puts there under it (WCW-252). */
const planIt = (P) => P.p.getByRole('button', { name: P.t('Plan it: add to my calendar') });
const cells = (P) => P.p.locator('button.ft-cell');
const count = (P) => P.p.locator('.ft-bar .ft-muted').innerText();
/** What a block says, as one line. */
const said = async (loc) => (await loc.innerText()).replace(/\u2060/g, '').replace(/\s+/g, ' ');
const shot = async (P, name) => { if (SHOTS) { await P.p.waitForTimeout(400); await P.p.screenshot({ path: `${SHOTS}/booked-${name}.png` }); } };
const fits = (P) => P.p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const linkBox = (P) => P.p.getByRole('textbox', { name: P.t('Link'), exact: true });
/** The days and free times in a link made by the page, read from the link itself. */
const inLink = (url) => {
  const body = JSON.parse(Buffer.from(url.split('#')[1].slice(1), 'base64url').toString('utf8'));
  return url.split('#')[1][0] === '1' ? { week: body[0], people: body[1] } : { week: body[0], span: body[1], people: body[2] };
};
/** A week link with two people free in the same blocks (each day: morning, afternoon, evening, night). */
const weekLink = (names, blocks, week = '2026-12-26') => `${B}/t#1${Buffer.from(JSON.stringify([week, names.map((x) => [x, blocks.reduce((s, i) => s + 2 ** i, 0).toString(36)])])).toString('base64url')}`;

// ---------- 1. booked ----------

/** Two people, both free on Wednesday 30 December from 18:00 to midnight. */
async function couple(P) {
  await P.p.goto(B + '/app');
  await P.p.getByRole('button', { name: /demo data/i }).click();
  await P.p.waitForSelector('main .today-widget');
  await P.p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const at = (d, h) => new Date(`2026-12-${d}T${h}:00+01:00`).getTime();
    const home = s.spaces.find((x) => x.kind === 'household');
    s.spaces = [home];
    s.activeSpaceId = home.id;
    for (const k of ['tasks', 'polls', 'meals']) s[k] = [];
    s.availability = home.members.map((m, i) => ({ id: `a${i}`, spaceId: home.id, memberId: m.id, status: 'free', start: at(30, '18:00'), end: at(31, '00:00') }));
    s.events = [];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
}
const plans = (P) => P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).events.map((e) => `${e.title} ${new Date(e.start).toLocaleDateString('en-CA')} ${new Date(e.start).toTimeString().slice(0, 5)}-${new Date(e.end).toTimeString().slice(0, 5)}`));

async function booked(b) {
  const P = await phone(b);
  const { p } = P;
  await couple(P);
  await p.goto(B + '/app/find-time');
  const free = p.locator('section[aria-labelledby="conf-h"]');
  await free.waitFor();
  ok(/Wed 30 Dec · 18:00/.test(await said(free)), 'Find time: Wednesday from 18:00, before anything is booked');
  await free.getByRole('button', { name: 'Plan', exact: true }).first().click();
  const sheet = p.getByRole('dialog', { name: 'Plan it' });
  await sheet.getByLabel('What’s the plan?').fill('Dinner');
  ok(!(await sheet.getByTestId('booked-note').count()), 'an open time says nothing about other plans');
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await p.waitForFunction(() => /Wed 30 Dec · 20:00/.test(document.querySelector('section[aria-labelledby="conf-h"]').textContent.replace(/\u2060/g, '').replace(/\u00a0/g, ' ')));
  ok(!/18:00/.test(await free.innerText()), 'after Dinner 18:00 to 20:00, Find time offers 20:00 to midnight');
  await shot(P, 'find-time-after');

  await p.goto(B + '/app/calendar?date=2026-12-30');
  const day = p.locator('section[aria-labelledby="day-h"]');
  await day.getByText('Dinner').first().waitFor();
  ok(/Everyone’s free 20:00–0:00/.test(await said(day)), 'the calendar says the same: everyone’s free from 20:00');

  // A plan over it: said before it is saved, and the choice is yours.
  await day.getByRole('button', { name: 'Add plan' }).click();
  const form = p.getByRole('dialog', { name: 'New plan' });
  await form.getByLabel('What').first().fill('Cinema 19:00-21:00');
  const note = form.getByTestId('booked-note');
  await note.waitFor();
  ok(/Dinner · 18:00–20:00/.test(await said(note)), 'Cinema at 19:00: there’s already a plan then, Dinner 18:00–20:00');
  ok(await form.getByRole('button', { name: 'Add anyway' }).isVisible() && !(await form.getByRole('button', { name: 'Add plan', exact: true }).count()), 'and the button says what it does: Add anyway');
  await shot(P, 'warning');
  await form.getByLabel('What').first().fill('Cinema 20:00-22:00');
  await note.waitFor({ state: 'detached' });
  ok(await form.getByRole('button', { name: 'Add plan', exact: true }).isVisible(), 'at 20:00, when dinner is over, nothing stands in the way');
  await form.getByLabel('What').first().fill('Cinema 19:00-21:00');
  await form.getByRole('button', { name: 'Add anyway' }).click();
  await p.getByText('“Cinema” is in the calendar').first().waitFor();
  ok((await plans(P)).join() === 'Dinner 2026-12-30 18:00-20:00,Cinema 2026-12-30 19:00-21:00', 'Add anyway adds it: two at once can be meant');

  // Changing a plan: it doesn't clash with itself.
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    s.events = s.events.filter((e) => e.title === 'Dinner');
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await day.getByRole('button', { name: 'More for Dinner' }).click();
  await p.getByRole('menu').getByRole('menuitem', { name: 'Edit' }).click();
  const edit = p.getByRole('dialog', { name: 'Change plan' });
  await edit.getByRole('button', { name: 'Save', exact: true }).waitFor();
  ok(!(await edit.getByTestId('booked-note').count()), 'changing Dinner says nothing about Dinner');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

// ---------- 2. passed ----------

async function passed(b) {
  // Saturday afternoon, a new link: the morning is over.
  const P = await phone(b);
  const { p } = P;
  await p.goto(B + '/t');
  await p.locator('form.ft-form').waitFor();
  ok(await cells(P).nth(0).isDisabled() && await cells(P).nth(0).getAttribute('aria-label') === 'Saturday 26 December, Morning 6–12: over', 'Saturday 15:30: Saturday morning can’t be picked, and says it is over');
  ok(await cells(P).nth(1).isEnabled() && await cells(P).nth(4).isEnabled(), 'this afternoon and Sunday morning can');
  await button(P, 'Morning every day').click();
  ok(/^6 of 27 /.test(await count(P)), 'a whole column marks the six mornings still to come');
  await button(P, 'Clear').click();
  await button(P, 'All of Saturday 26 December').click();
  ok(/^3 of 27 /.test(await count(P)), 'a whole day marks what is left of it');
  await shot(P, 'grid');

  // An old link, from this morning, both free then and on no other time.
  const S = await phone(b);
  await S.p.goto(weekLink(['Alex', 'Sam'], [0]));
  await S.p.getByRole('button', { name: 'Already answered? See the result' }).click();
  await S.p.locator('.ft-grid').waitFor();
  ok(await S.p.locator('h1').innerText() === 'Your time together has passed' && !(await S.p.getByTestId('best-bet').count()), 'an old link: Saturday morning is no best bet any more, and the page says so');
  ok(!(await planIt(S).count()) && !(await S.p.getByText(/No time together/).count()), 'nothing to put in a calendar, and it isn’t called no time together');
  await shot(S, 'result-passed');

  // With a later time in it, that one wins, however long the morning and afternoon were.
  const L = await phone(b, { at: SAT('19:30') });
  await L.p.goto(weekLink(['Alex', 'Sam'], [0, 1, 10]));
  await L.p.getByRole('button', { name: 'Already answered? See the result' }).click();
  ok(/Mon evening/.test(await L.p.getByTestId('best-bet').innerText()), 'Saturday 19:30: Monday evening is the best bet, not the Saturday that is over');
  ok(await L.p.locator('span.ft-cell.is-shared').count() === 1 && await L.p.locator('span.ft-cell.is-over').count() === 2, 'one shared time lights up; what is over stays quiet');

  // Running now: the calendar file starts now, not at noon.
  const R = await phone(b);
  await R.p.goto(weekLink(['Alex', 'Sam'], [1]));
  await R.p.getByRole('button', { name: 'Already answered? See the result' }).click();
  const [file] = await Promise.all([R.p.waitForEvent('download'), planIt(R).click()]);
  const ics = fs.readFileSync(await file.path(), 'utf8');
  ok(/DTSTART[^\n]*20261226T(143000Z|153000)/.test(ics) && /DTEND[^\n]*20261226T(163000Z|173000)/.test(ics), `a time that is running starts now in the calendar file (${/DTSTART[^\r\n]*/.exec(ics)[0]})`);

  // A guest who opens a link with nothing left in it isn't asked for an answer that can't help.
  const G = await phone(b);
  await G.p.goto(weekLink(['Alex'], [0]));
  await G.p.getByRole('heading', { name: 'These times have passed' }).waitFor();
  ok(await button(G, 'Start a new link').isVisible(), 'a link whose every time has passed says so and offers a new one');

  // The tab stays open over noon: read again when it comes back into view.
  const T = await phone(b, { at: SAT('09:00') });
  await T.p.goto(B + '/t');
  await T.p.locator('form.ft-form').waitFor();
  await cells(T).nth(0).click();
  ok(/^1 of 28 /.test(await count(T)), 'at 9:00 this morning can be marked');
  await T.p.clock.setFixedTime(SAT('13:00'));
  await T.p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await T.p.waitForFunction(() => document.querySelector('button.ft-cell').disabled);
  ok(/Nothing marked yet/.test(await count(T)), 'at 13:00 the open tab knows it is over: not marked, not sent');

  // Night shifts: Saturday's night is Sunday 0:00 to 6:00.
  const N = await phone(b, { at: new Date('2026-12-27T02:00:00+01:00') });
  await N.p.goto(weekLink(['Alex', 'Sam'], [3]));
  await N.p.getByRole('button', { name: 'Already answered? See the result' }).click();
  ok(/Sat night/.test(await N.p.getByTestId('best-bet').innerText()), 'Sunday 2:00: Saturday’s night is still running');
  for (const X of [P, S, L, R, G, T, N]) { ok(!X.errors.length, `no page errors (${X.errors.join('; ')})`); await X.ctx.close(); }
}

// ---------- 3. nothing marked is lost ----------

async function spans(b) {
  const P = await phone(b);
  const { p } = P;
  const span = (name) => p.getByRole('radio', { name }).click();
  await p.goto(B + '/t');
  await p.locator('form.ft-form').waitFor();
  await button(P, 'Every evening').click();
  ok(/^7 /.test(await count(P)), 'seven evenings marked');
  await span('Weekends');
  ok(/^2 /.test(await count(P)), 'Weekends shows the two of them that are its own');
  await cells(P).nth(3 * 4 + 1).click(); // Sunday 3 January, afternoon
  await span('1 week');
  ok(/^7 /.test(await count(P)), 'back to 1 week: all seven evenings are there');
  await span('2 weeks');
  ok(/^8 /.test(await count(P)), '2 weeks has them too, and the one marked in Weekends');

  await span('Weekends');
  await p.getByLabel('Your name').fill('Alex');
  await button(P, 'Get my link').click();
  await linkBox(P).waitFor();
  const sent = inLink(await linkBox(P).inputValue());
  ok(sent.span === 'e' && sent.people[0][1].length === 8 && [...sent.people[0][1]].filter((x) => x !== '0').length === 3, 'the weekend link holds its eight days and three times, none of the weekday evenings');
  await button(P, 'Edit times').click();
  await p.locator('form.ft-form').waitFor();
  ok(/^3 /.test(await count(P)), 'Edit times: the three are marked');
  await span('1 week');
  ok(/^7 /.test(await count(P)), 'and the week is still whole behind them');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

// ---------- 4. the day in view ----------

async function dayInView(b) {
  const P = await phone(b);
  const { p } = P;
  await couple(P);
  const dayField = () => p.getByRole('dialog', { name: 'New plan' }).locator('input').evaluateAll((x) => x.map((i) => i.value).find((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)));
  const plus = async (kind) => {
    await p.locator('nav.nav .add').click();
    await p.locator('.kind-word').filter({ hasText: new RegExp(`^${kind}$`) }).click();
  };
  const close = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.waitForTimeout(500); };
  const pickDay = (d) => p.locator('.pager-strip > :first-child .weekday, .weekday').filter({ has: p.locator(`.weekday-num:text-is("${d}")`) }).first().click();
  await p.goto(B + '/app/calendar');
  await p.waitForSelector('.weekstrip');
  await plus('Plan');
  ok(await dayField() === '2026-12-26', 'today in view: + starts on today');
  await close();
  await p.getByRole('button', { name: 'Next week' }).click();
  await p.waitForTimeout(600);
  await pickDay(30);
  await plus('Plan');
  ok(await dayField() === '2026-12-30', 'Wednesday 30 December in view: + starts there');
  const what = p.getByRole('dialog', { name: 'New plan' }).getByLabel('What').first();
  await what.fill('Dinner Fri');
  ok(await dayField() === '2027-01-01', 'a day in the name wins');
  await what.fill('Dinner');
  ok(await dayField() === '2026-12-30', 'taken out again, it is the day in view, not today');
  await what.fill('Dinner 19:00');
  ok(await dayField() === '2026-12-30', 'and a time in the name leaves it there');
  await shot(P, 'plus');
  await close();
  await plus('Task');
  const todo = p.getByRole('dialog', { name: 'New task' });
  await todo.getByRole('textbox').first().fill('Pick up the cake 10:00');
  await todo.locator('button[type=submit]').click();
  await p.getByText(/Added “Pick up the cake/).first().waitFor();
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.at(-1).due) === '2026-12-30', 'a to-do starts on that day as well');
  await pickDay(1);
  await p.getByRole('button', { name: 'Add plan' }).first().click();
  ok(await dayField() === '2027-01-01', 'over the turn of the month: "Add plan" on Friday 1 January');
  await close();
  await plus('Plan');
  ok(await dayField() === '2027-01-01', '+ says the same');
  await p.getByRole('dialog', { name: 'New plan' }).getByLabel('What').first().fill('Brunch');
  await p.getByRole('dialog', { name: 'New plan' }).getByRole('button', { name: 'Add plan', exact: true }).click();
  await p.getByText('“Brunch” is in the calendar').first().waitFor();
  ok((await plans(P)).some((x) => x.startsWith('Brunch 2027-01-01')) && /1 Jan/.test(await p.locator('#day-h').innerText()) && await p.locator('section[aria-labelledby="day-h"]').getByText('Brunch').first().isVisible(), 'saved on that day, and that day is still on the screen');
  // Another screen: nothing is left of the calendar's day.
  await p.locator('nav.nav [data-tour="nav-spaces"]').click();
  await p.waitForURL(/\/app\/spaces/);
  await p.waitForTimeout(600);
  await plus('Plan');
  ok(await dayField() === '2026-12-26', 'on another screen + starts on today');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

// ---------- 5. plans and the clock, on every screen (WCW-251) ----------

const EVENING = [30, '18:00', '22:00'];
/** The two of them as a couple, with these hours free for both ([day of December, from, to]). `alone` are the first one's only. */
async function pair(P, free, { events = [], alone = [] } = {}) {
  if (!P.p.url().startsWith(B)) await couple(P); // once: after that the same space gets other hours
  await P.p.evaluate(({ free, alone, events }) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const at = (d, h) => new Date(`2026-12-${d}T${h}:00+01:00`).getTime();
    const [home] = s.spaces;
    home.kind = 'couple';
    home.members = home.members.slice(0, 2);
    const mark = (m, i) => ([d, from, to]) => ({ id: `f${i}-${d}-${from}`, spaceId: home.id, memberId: m.id, status: 'free', start: at(d, from), end: at(to > from ? d : d + 1, to) });
    s.availability = [...home.members.flatMap((m, i) => free.map(mark(m, i))), ...alone.map(mark(home.members[0], 0))];
    s.events = events.map(([title, d, from, to], i) => ({ id: `p${i}`, spaceId: home.id, title, allDay: false, start: at(d, from), end: at(d, to) }));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, { free, alone, events });
}
/** The phone comes back out of the pocket at that time. */
async function later(P, at) {
  await P.p.clock.setFixedTime(at);
  await P.p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await P.p.waitForTimeout(500);
}
const newPlan = (P) => P.p.getByRole('dialog', { name: 'New plan' });
const dayIn = (P) => newPlan(P).locator('input').evaluateAll((x) => x.map((i) => i.value).find((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)));
const pollBar = (P) => P.p.locator('.floating button');

async function typed(b) {
  const P = await phone(b);
  const { p } = P;
  await pair(P, [[26, '18:00', '23:00'], EVENING]);
  await p.goto(B + '/app/calendar');
  const day = p.locator('section[aria-labelledby="day-h"]');
  await day.getByRole('button', { name: 'Add plan' }).click();
  const what = newPlan(P).getByLabel('What').first();
  await what.fill('Breakfast 9am');
  ok(await dayIn(P) === '2026-12-27', '15:30, "Add plan" on today: "Breakfast 9am" is tomorrow’s, as with +');
  await what.fill('Walk 17:00');
  ok(await dayIn(P) === '2026-12-26', 'a time still ahead is today’s');
  await newPlan(P).getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Today' }).click();
  await what.fill('Breakfast 9am');
  ok(await dayIn(P) === '2026-12-26', 'today picked by hand stays, whatever the time');
  await p.goto(B + '/app/calendar?date=2026-12-30');
  await day.getByRole('button', { name: 'Add plan' }).click();
  await what.fill('Breakfast 9am');
  ok(await dayIn(P) === '2026-12-30', 'opened on Wednesday, it stays Wednesday');
  await what.fill('Breakfast today 9am');
  ok(await dayIn(P) === '2026-12-26', 'a day in the words is that day');

  await p.goto(B + '/app');
  await p.getByRole('button', { name: 'Plan tonight' }).click();
  await what.fill('Breakfast 9am');
  ok(await dayIn(P) === '2026-12-27', '"Plan tonight" does the same');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

async function today(b) {
  const P = await phone(b);
  const { p } = P;
  await pair(P, [[26, '18:00', '23:00'], EVENING]);
  await p.goto(B + '/app');
  const card = p.getByTestId('countdown'), tonight = p.locator('section[aria-labelledby="tonight-h"]');
  ok(/Next evening together.*18:00–23:00/.test(await said(card)) && /Everyone is free tonight\./.test(await said(tonight)), 'Today: the evening is free, and both cards say so');
  await card.getByRole('button', { name: 'Plan it' }).click();
  await newPlan(P).getByLabel('What').first().fill('Dinner');
  await newPlan(P).getByRole('button', { name: 'Add plan', exact: true }).click();
  await p.getByText('“Dinner” is in the calendar').first().waitFor();
  ok(/Next plan together.*Dinner.*18:00–20:00/.test(await said(card)) && !(await card.getByRole('button', { name: 'Plan it' }).count()), 'planned from it, the card is about Dinner at once');
  ok(/Dinner · 18:00–20:00/.test(await said(tonight)) && !/free/i.test(await said(tonight)) && !(await tonight.getByRole('button', { name: 'Plan tonight' }).count()), 'Tonight says what is planned with them, and nobody is "free"');
  ok(await tonight.getByRole('link', { name: 'Open plan' }).getAttribute('href') === '/app/calendar?date=2026-12-26', 'and leads to that plan');
  await tonight.scrollIntoViewIfNeeded();
  await shot(P, 'tonight-planned');
  await p.getByRole('button', { name: 'Undo' }).click();
  await tonight.getByRole('button', { name: 'Plan tonight' }).waitFor();
  ok(/Next evening together/.test(await said(card)), 'taken out again, the evening is free again');

  // A plan that was moved from the calendar.
  await pair(P, [EVENING], { events: [['Dinner', 28, '18:00', '20:00']] });
  await p.goto(B + '/app');
  ok(/Next plan together.*Dinner.*In 2 days/.test(await said(card)), 'Dinner on Monday is next');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

async function ticks(b) {
  const P = await phone(b);
  const { p } = P;
  await pair(P, [[29, '18:00', '22:00'], EVENING]);
  await p.goto(B + '/app/find-time');
  const free = p.locator('section[aria-labelledby="conf-h"]');
  const box = (words) => free.getByRole('checkbox', { name: words });
  await box(/Tue 29 Dec/).click();
  await box(/Wed 30 Dec/).click();
  ok(await pollBar(P).innerText() === 'Create a poll with 2 times', 'Tuesday and Wednesday ticked: a poll with 2 times');
  await free.getByRole('button', { name: 'Plan', exact: true }).first().click();
  const sheet = p.getByRole('dialog', { name: 'Plan it' });
  ok(/Tue 29/.test(await sheet.innerText()), 'Plan on Tuesday');
  await sheet.getByLabel('What’s the plan?').fill('Dinner');
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok(await pollBar(P).innerText() === 'Pick one more time for a poll' && await pollBar(P).isDisabled(), 'Tuesday is planned: one time is left, and the button counts one');
  ok(!(await box(/Tue 29 Dec/).isChecked()) && await box(/Wed 30 Dec/).isChecked(), 'what is left of Tuesday isn’t ticked, Wednesday is');
  ok(/Tue 29 Dec · 20:00/.test(await said(free)), 'Tuesday has two hours left, from 20:00');
  await box(/Tue 29 Dec/).click();
  await pollBar(P).click();
  const poll = p.getByRole('dialog', { name: 'New date poll' });
  ok(/2 times from Find time/.test(await poll.innerText()), 'ticked again: 2 times');
  await poll.getByRole('button', { name: 'Add poll' }).click();
  await p.getByText('Poll created. Everyone can vote now.').waitFor();
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).polls[0].options.length) === 2, 'and the poll has both');

  // The clock takes one of the two while the sheet is open.
  await pair(P, [[26, '15:00', '18:00'], EVENING]);
  await p.goto(B + '/app/find-time');
  await box(/Sat 26 Dec/).click();
  await box(/Wed 30 Dec/).click();
  await later(P, SAT('15:50'));
  ok(await box(/Sat 26 Dec · 16:00/).isChecked() && await pollBar(P).innerText() === 'Create a poll with 2 times', 'a time that is running stays ticked while it runs');
  await pollBar(P).click();
  await later(P, SAT('17:30'));
  await poll.getByRole('button', { name: 'Add poll' }).click();
  ok(/Add at least two options\./.test(await poll.getByRole('alert').innerText()), 'one of the two has passed under the open sheet: it says why there is no poll');
  await shot(P, 'poll-error');

  // A plan takes the first hours of a ticked time that is running, and is over: what is left was never ticked.
  // (It holds no 18:00 to 20:00: with that evening in it, "Plan" would offer the evening, WCW-252.)
  await pair(P, [[26, '15:30', '19:55'], EVENING]);
  await p.clock.setFixedTime(SAT('15:30'));
  await p.goto(B + '/app/find-time');
  await box(/Sat 26 Dec/).click();
  await box(/Wed 30 Dec/).click();
  await free.getByRole('button', { name: 'Plan', exact: true }).first().click();
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok((await plans(P)).join() === 'Time together 2026-12-26 15:30-17:30', 'two hours of today are planned');
  await later(P, SAT('17:35'));
  ok(await box(/Sat 26 Dec · 17:45/).count() === 1 && !(await box(/Sat 26 Dec/).isChecked()) && await pollBar(P).innerText() === 'Pick one more time for a poll', 'the plan is over: what is left of today is on offer, and not ticked by itself');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

async function lastReading(b) {
  // A link to today, left open overnight, and a day looked back at.
  const P = await phone(b);
  const { p } = P;
  await pair(P, [[26, '18:00', '23:00'], EVENING]);
  const plus = async () => { await p.locator('nav.nav .add').click(); await p.locator('.kind-word').filter({ hasText: /^Plan$/ }).click(); await newPlan(P).waitFor(); };
  const close = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.waitForTimeout(500); };
  await p.goto(B + '/app/calendar?date=2026-12-26');
  await p.waitForSelector('.weekstrip');
  await later(P, new Date('2026-12-27T09:00:00+01:00'));
  ok(/27 Dec/.test(await p.locator('#day-h').innerText()), 'opened from Today and left open overnight: the calendar is on the new day');
  await plus();
  ok(await dayIn(P) === '2026-12-27', 'and + adds to it, not to yesterday');
  await close();
  await p.goto(B + '/app/calendar?date=2026-12-26');
  await p.waitForFunction(() => /26 Dec/.test(document.querySelector('#day-h')?.textContent ?? ''));
  await plus();
  ok(await dayIn(P) === '2026-12-27', 'yesterday looked back at: + still adds today');
  await close();
  await p.getByRole('button', { name: 'Add plan' }).first().click();
  ok(await dayIn(P) === '2026-12-26', 'its own "Add plan" is for that day');
  await close();

  // Two weeks, one poll.
  await p.clock.setFixedTime(SAT('15:30'));
  await pair(P, [[29, '18:00', '22:00'], EVENING]);
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const [home] = s.spaces;
    for (const m of home.members) s.availability.push({ id: `n${m.id}`, spaceId: home.id, memberId: m.id, status: 'free', start: new Date('2027-01-05T18:00:00+01:00').getTime(), end: new Date('2027-01-05T22:00:00+01:00').getTime() });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.goto(B + '/app/find-time');
  const free = p.locator('section[aria-labelledby="conf-h"]');
  const box = (words) => free.getByRole('checkbox', { name: words });
  await box(/Wed 30 Dec/).click();
  await p.getByRole('button', { name: 'Next week' }).click();
  await box(/Tue 5 Jan/).click();
  ok(await pollBar(P).innerText() === 'Create a poll with 2 times', 'one time ticked this week and one next week: a poll with 2 times');
  await shot(P, 'two-weeks');
  await p.getByRole('button', { name: 'Previous week' }).click();
  await box(/Wed 30 Dec/).waitFor();
  ok(await box(/Wed 30 Dec/).isChecked() && await pollBar(P).innerText() === 'Create a poll with 2 times', 'back in this week its tick is still there');
  await pollBar(P).click();
  const poll = p.getByRole('dialog', { name: 'New date poll' });
  await poll.getByRole('button', { name: 'Add poll' }).click();
  await p.getByText('Poll created. Everyone can vote now.').first().waitFor();
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).polls[0].options.map((o) => new Date(o.start).toLocaleDateString('en-CA')).join()) === '2026-12-30,2027-01-05', 'and the poll asks about both, the earlier one first');

  // Both free from Sunday evening to Wednesday evening: a day each, never "the whole weekend" as one time.
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const [home] = s.spaces;
    s.polls = [];
    s.availability = home.members.map((m) => ({ id: `w${m.id}`, spaceId: home.id, memberId: m.id, status: 'free', start: new Date('2026-12-27T18:00:00+01:00').getTime(), end: new Date('2026-12-30T18:00:00+01:00').getTime() }));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.goto(B + '/app/find-time');
  await box(/Sun 27 Dec/).waitFor();
  const days = await free.getByRole('checkbox').evaluateAll((x) => x.map((e) => (e.getAttribute('aria-label') || e.labels?.[0]?.textContent || '').replace(/\u2060/g, '').replace(/\u00a0/g, ' ')));
  ok(days.length === 4 && ['Sun 27 Dec', 'Mon 28 Dec', 'Tue 29 Dec', 'Wed 30 Dec'].every((d) => days.filter((x) => x.includes(d)).length === 1), `free for three days on end: one time a day to choose from (${days.join(' | ')})`);
  await shot(P, 'day-by-day');
  await box(/Mon 28 Dec/).click();
  await box(/Wed 30 Dec/).click();
  ok(await pollBar(P).innerText() === 'Create a poll with 2 times', 'and a poll can ask about two of them');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

async function planForm(b) {
  const P = await phone(b, { hasTouch: false, isMobile: false }); // typed times, not the wheels
  const { p } = P;
  // Every day is marked; Wednesday evening is the only time they share.
  await pair(P, [[30, '18:00', '20:00']], { alone: [26, 27, 28, 29, 31].map((d) => [d, '18:00', '20:00']) });
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const [home] = s.spaces;
    const add = (m, d, status) => s.availability.push({ id: `x${m}${d}`, spaceId: home.id, memberId: home.members[m].id, status, start: new Date(`${d}T18:00:00+01:00`).getTime(), end: new Date(`${d}T20:00:00+01:00`).getTime() });
    for (const d of ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01']) add(1, d, 'busy');
    add(0, '2027-01-01', 'free');
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.goto(B + '/app/find-time');
  const free = p.locator('section[aria-labelledby="conf-h"]');
  await free.getByRole('button', { name: 'Plan', exact: true }).click();
  const sheet = p.getByRole('dialog', { name: 'Plan it' });
  const time = async (name, v) => { const f = sheet.getByRole('combobox', { name }).or(sheet.getByRole('textbox', { name, exact: true })).first(); await f.fill(v); await f.press('Tab'); };
  await time('From', '20:00');
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await p.waitForTimeout(400);
  const early = sheet.getByText('End after it starts (or before 06:00 for overnight).');
  ok((await plans(P)).length === 0 && await early.isVisible(), '20:00 to 20:00 is refused, in the words of the normal form');
  await shot(P, 'plan-form-error');
  await time('From', '18:00');
  ok(!(await early.count()), 'put right, the message goes');
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok((await plans(P)).join() === 'Time together 2026-12-30 18:00-20:00', 'and it is saved for two hours');
  ok(/The time you share is already planned/.test(await said(free)) && !/Nobody is free/.test(await said(free)), 'the one time they shared is planned: Find time says that, not "Nobody is free"');
  await shot(P, 'find-time-taken');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

async function leftOpen(b) {
  const SUN = new Date('2026-12-27T09:00:00+01:00');
  // Today, on a Saturday afternoon and looked at again on Sunday.
  const P = await phone(b);
  const { p } = P;
  await pair(P, [[26, '18:00', '23:00'], [27, '18:00', '23:00'], EVENING], { events: [['Dinner', 26, '18:00', '20:00']] });
  await p.goto(B + '/app');
  await p.getByRole('region', { name: /Timeline: today/ }).waitFor();
  const strip = p.locator('.hrs-scroll');
  await strip.evaluate((el) => { el.scrollLeft = 60; });
  await p.evaluate(() => window.scrollTo(0, 320));
  await p.waitForTimeout(400);
  const where = () => p.evaluate(() => [Math.round(scrollY), Math.round(document.querySelector('.hrs-scroll').scrollLeft)].join());
  const before = await where();
  await later(P, SAT('15:45'));
  ok(await where() === before, `a quarter of an hour later nothing has jumped (${before})`);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.locator('nav.nav .add').click();
  await p.locator('.kind-word').filter({ hasText: /^Plan$/ }).click();
  await newPlan(P).getByLabel('What').first().fill('Skating with the');
  await later(P, SUN);
  ok(await newPlan(P).isVisible() && await newPlan(P).getByLabel('What').first().inputValue() === 'Skating with the', 'back on Sunday: the plan you were writing is still there');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const head = await said(p.locator('main'));
  ok(/Sunday 27 December/.test(head) && !/Today at 18:00: Dinner/.test(head) && /Next evening together.*18:00–23:00/.test(await said(p.getByTestId('countdown'))), 'and Today is Sunday, not Dinner on Saturday');

  // Find time.
  await p.clock.setFixedTime(SAT('15:30'));
  await p.goto(B + '/app/find-time');
  const free = p.locator('section[aria-labelledby="conf-h"]');
  ok(/Sat 26 Dec · 20:00/.test(await said(free)), 'Find time on Saturday: from 20:00, after Dinner');
  await free.getByRole('button', { name: 'Plan', exact: true }).last().click();
  const sheet = p.getByRole('dialog', { name: 'Plan it' });
  await sheet.getByLabel('What’s the plan?').fill('Cinema');
  await later(P, SAT('21:30'));
  ok(await sheet.getByLabel('What’s the plan?').inputValue() === 'Cinema', 'at 21:30 the open sheet and its words are still there');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  ok(!/Sat 26 Dec/.test(await said(free)), 'and Saturday, with an hour and a half left, isn’t offered for two hours');
  await later(P, SUN);
  ok(/Next 7 days/.test(await said(p.locator('main'))) && (await p.locator('.avail-dh strong').first().innerText()) === '27', 'on Sunday the seven days start with Sunday');

  // Calendar: today moves on, a day you chose stays.
  await p.clock.setFixedTime(SAT('15:30'));
  await p.goto(B + '/app/calendar');
  const title = p.locator('#day-h');
  ok(/Saturday 26/.test(await title.innerText()), 'Calendar on Saturday');
  await later(P, SUN);
  ok(/Sunday 27/.test(await title.innerText()) && /^27$/.test(await p.locator('.pager-strip > :first-child .weekday-num.is-today').innerText()), 'looked at again on Sunday, it is on Sunday');
  await p.getByRole('button', { name: 'Next week' }).click();
  await p.waitForTimeout(600);
  const chosen = await title.innerText();
  await later(P, new Date('2026-12-29T09:00:00+01:00'));
  ok(await title.innerText() === chosen, `a day you chose stays (${chosen})`);
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

async function twelve(b) {
  const P = await phone(b, { locale: 'en-US' });
  const { p } = P;
  await pair(P, [EVENING]);
  await p.goto(B + '/app/add');
  const what = p.getByRole('textbox', { name: 'What' }).first();
  await what.fill('Dinner Fri 7pm');
  const chips = async () => (await p.locator('.quick-chip').allInnerTexts()).join(' | ').replace(/\s/g, ' ');
  ok(/7:00 PM–9:00 PM/.test(await chips()) && !/19:00/.test(await p.locator('main').innerText()), `a 12-hour phone: the chip says what the fields say (${await chips()})`);
  await what.fill('Dinner');
  ok(/Usually 7:00 PM–9:00 PM/.test(await chips()), 'so does the usual time');
  await shot(P, 'twelve');
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

/** Free from the evening into the morning: every hour that is offered can be planned, and changed later. */
async function night(b) {
  const P = await phone(b, { hasTouch: false, isMobile: false }); // typed times, not the wheels
  const { p } = P;
  await pair(P, [[29, '18:00', '06:00'], [30, '22:00', '08:00']]);
  await p.goto(B + '/app/find-time');
  const free = p.locator('section[aria-labelledby="conf-h"]');
  const typeIn = async (sheet, name, v) => { const f = sheet.getByRole('combobox', { name }).or(sheet.getByRole('textbox', { name, exact: true })).first(); await f.fill(v); await f.press('Tab'); };
  ok(/Tue 29 Dec · 18:00–6:00/.test((await said(free)).replace(/06:00/g, '6:00')), 'Tuesday 18:00 to 6:00 is offered');
  await free.getByRole('button', { name: 'Plan', exact: true }).first().click();
  const sheet = p.getByRole('dialog', { name: 'Plan it' });
  await typeIn(sheet, 'To', '06:00');
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok((await plans(P)).join() === 'Time together 2026-12-29 18:00-06:00', 'and planned to its end');

  await p.goto(B + '/app/calendar?date=2026-12-29');
  const row = p.getByRole('listitem').filter({ hasText: 'Time together' }).first();
  await row.getByRole('button', { name: 'More for Time together' }).click();
  await p.getByRole('menuitem', { name: 'Edit' }).click();
  const change = p.getByRole('dialog', { name: 'Change plan' });
  await change.getByRole('textbox', { name: 'What' }).fill('Night train');
  await change.getByRole('button', { name: 'Save' }).click();
  await change.waitFor({ state: 'hidden' });
  ok((await plans(P)).join() === 'Night train 2026-12-29 18:00-06:00', 'a new name for it is saved, its hours stay');
  await row.getByRole('button', { name: 'More for Night train' }).or(p.getByRole('button', { name: 'More for Night train' })).first().click();
  await p.getByRole('menuitem', { name: 'Edit' }).click();
  await change.getByRole('button', { name: 'Evening', exact: true }).click();
  await typeIn(change, 'From', '20:00');
  await typeIn(change, 'To', '08:00');
  await change.getByRole('button', { name: 'Save' }).click();
  await change.waitFor({ state: 'hidden' });
  ok((await plans(P)).join() === 'Night train 2026-12-29 20:00-08:00', 'a time chip tapped on the way doesn’t stop the night from being put back');
  // A poll over a free weekend can make a plan of two nights.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events[0].start = new Date('2026-12-29T18:00:00+01:00').getTime(); s.events[0].end = new Date('2026-12-31T18:00:00+01:00').getTime(); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await p.reload();
  await p.getByRole('listitem').filter({ hasText: 'Night train' }).first().getByRole('button', { name: 'More for Night train' }).click();
  await p.getByRole('menuitem', { name: 'Edit' }).click();
  await change.getByRole('textbox', { name: 'What' }).fill('Cabin');
  await change.getByRole('button', { name: 'Save' }).click();
  await change.waitFor({ state: 'hidden' });
  ok(await p.evaluate(() => { const [e] = JSON.parse(localStorage.getItem('wcw-data-v1')).events; return e.title === 'Cabin' && e.end - e.start === 48 * 3600e3; }), 'two nights stay two nights');
  const span = () => p.evaluate(() => { const [e] = JSON.parse(localStorage.getItem('wcw-data-v1')).events; return [e.start, e.end].map((t) => new Date(t).toLocaleString('sv').slice(5, 16)).join(' to '); });
  const edit = async (how) => {
    await p.getByRole('button', { name: 'More for Cabin' }).first().click();
    await p.getByRole('menuitem', { name: 'Edit' }).click();
    await how();
    await change.getByRole('button', { name: 'Save' }).click();
    await change.waitFor({ state: 'hidden' });
    return span();
  };
  ok(await edit(async () => {
    await typeIn(change, 'To', '19:00');
    ok(/^Tue 29 Dec 18:00 – Thu 31 Dec 19:00$/.test(await said(change.getByTestId('plan-days'))), 'the form says until which day');
  }) === '12-29 18:00 to 12-31 19:00', 'an hour longer is an hour longer, not one evening');
  ok(await edit(() => change.getByRole('button', { name: 'Evening', exact: true }).click()) === '12-29 19:00 to 12-29 21:00', 'and Evening means one evening');
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events[0].end = new Date('2026-12-30T06:00:00+01:00').getTime(); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });

  // Hours after midnight are on the day after the evening they belong to.
  await p.goto(B + '/app/find-time');
  await free.getByText(/Wed\s30\sDec/).first().waitFor();
  await free.getByRole('button', { name: 'Plan', exact: true }).first().click();
  const offered = await said(sheet);
  await typeIn(sheet, 'From', '00:30');
  await typeIn(sheet, 'To', '03:00');
  const next = /Wed 30 Dec/.test(offered) ? ['Thu 31 Dec', '12-31'] : ['Wed 30 Dec', '12-30'];
  ok((await said(sheet.getByTestId('plan-day'))).replace(/[\u2060]/g, '').replace(/ 0?0:30/, ' 0:30').replace('03:00', '3:00') === `${next[0]} · 0:30–3:00`, 'From 0:30 in an evening until the morning: the sheet names the day after it');
  await sheet.getByRole('button', { name: /^Add/ }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok((await plans(P)).at(-1) === `Time together 2026-${next[1]} 00:30-03:00`, 'and it is planned on that day, not the night before');
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events.pop(); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });

  await p.goto(B + '/app/calendar?date=2026-12-30');
  await p.getByRole('button', { name: /^Plan something 22:00 to 0?8:00$/ }).click();
  await newPlan(P).getByRole('textbox', { name: 'What' }).fill('Late film');
  await newPlan(P).getByRole('button', { name: 'Add plan' }).click();
  await newPlan(P).waitFor({ state: 'hidden' });
  ok((await plans(P))[1] === 'Late film 2026-12-30 22:00-00:00', 'Plan in the calendar fills in hours it takes: the first two');

  // Two times on one day stand by the clock, also while the first one gets shorter than the second.
  await pair(P, [[26, '14:00', '18:00'], [26, '19:00', '22:00']]);
  await p.clock.setFixedTime(SAT('14:50'));
  await p.goto(B + '/app/find-time');
  const starts = async () => (await said(free)).match(/Sat 26 Dec · \d+:\d+/g)?.map((x) => x.split('· ')[1]).join();
  ok(await starts() === '15:00,19:00', `the running time first, then the evening (${await starts()})`);
  await later(P, SAT('15:05'));
  ok(await starts() === '15:15,19:00', `they don't swap under a thumb when the clock moves on (${await starts()})`);
  ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

// ---------- what these say, in every language ----------

async function words(b, lang) {
  const P = await phone(b, { lang, width: 320 });
  const { p } = P;
  await p.goto(B + '/t');
  await p.locator('form.ft-form').waitFor();
  const over = await cells(P).nth(0).getAttribute('aria-label');
  ok(await cells(P).nth(0).isDisabled() && over.endsWith(DICT[lang]['a time that has passed|over'] ?? 'over') && await fits(P), `${lang}: "${over}"`);
  await p.goto(weekLink(['Alex', 'Sam'], [0]));
  await button(P, 'Already answered? See the result').click();
  await p.getByRole('heading', { name: P.t('Your time together has passed') }).waitFor();
  ok(await fits(P), `${lang}: a time that has passed fits 320 px`);
  await shot(P, `passed-${lang}-320`);
  await p.goto(B + '/version.json');
  await p.goto(weekLink(['Alex'], [0]));
  await p.getByRole('heading', { name: P.t('These times have passed') }).waitFor();
  ok(await fits(P), `${lang}: so does a link that has run out`);

  await p.evaluate(() => {
    const at = (h) => new Date(`2026-12-30T${h}:00+01:00`).getTime();
    localStorage.setItem('wcw-data-v1', JSON.stringify({ v: 1, profile: { name: 'Sam', onboarded: true, currency: 'CZK' }, activeSpaceId: 's', availability: [], tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], spaces: [{ id: 's', name: 'Sam & Alex', kind: 'couple', owner: 'me', createdAt: 1, members: [{ id: 'me', name: 'Sam' }, { id: 'x', name: 'Alex' }] }], events: [{ id: 'e', spaceId: 's', title: 'Dinner at the Italian place', start: at('18:00'), end: at('20:00'), allDay: false }, { id: 'f', spaceId: 's', title: 'Call', start: at('19:00'), end: at('19:30'), allDay: false }] }));
  });
  await p.goto(B + '/app/calendar?date=2026-12-30');
  await p.locator('section[aria-labelledby="day-h"]').getByRole('button', { name: P.t('Add plan') }).click();
  const note = p.getByTestId('booked-note');
  await note.waitFor(); // the usual slot, 18:00 to 20:00, lies over both
  await p.waitForTimeout(500);
  const say = await p.getByRole('button', { name: P.t('Add anyway'), exact: true }).evaluate((el) => { const r = el.getBoundingClientRect(); return { inside: r.left >= 0 && r.right <= innerWidth, cut: el.scrollWidth > el.clientWidth + 1 }; });
  ok((await note.innerText()).includes(P.t('There’s already a plan then')) && say.inside && !say.cut && await note.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${lang}: the warning and its button fit`);
  await note.scrollIntoViewIfNeeded();
  await shot(P, `warning-${lang}-320`);
  ok(!P.errors.length, `${lang}: no page errors (${P.errors.join('; ')})`);
  await P.ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const only = process.env.ONLY?.split(',');
  const step = async (name, f) => { if (!only || only.includes(name)) await f(); };
  await step('booked', () => booked(b));
  await step('passed', () => passed(b));
  await step('spans', () => spans(b));
  await step('day', () => dayInView(b));
  await step('typed', () => typed(b));
  await step('today', () => today(b));
  await step('ticks', () => ticks(b));
  await step('last', () => lastReading(b));
  await step('form', () => planForm(b));
  await step('open', () => leftOpen(b));
  await step('twelve', () => twelve(b));
  await step('night', () => night(b));
  for (const lang of Object.keys(DICT)) await step('words', () => words(b, lang));
  await b.close();
  console.log(`\n${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
