// "Today together" and its weekly score (WCW-261), beta build only (NEXT_PUBLIC_TOGETHER_SCORE=beta): what is shared today,
// one tick each, and one number for the week that only climbs. A tick counts once and an un-tick takes back just that; a plan
// that happened is worth most, one that moved or didn't happen costs nothing; what was said about a plan can be changed or
// taken back; a week can be paused; the number can be switched off and what is to be done stays. Then: another space, what
// somebody else did, Sunday's look back, and 320 px in Czech, Polish, Ukrainian and Bulgarian.
// With DAY_OFF=1 it checks a normal build instead: nothing of it is there.
//   BASE_URL=http://localhost:3000 node e2e/day-together.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NOW = '2027-03-10T15:00:00+01:00'; // a Wednesday
const at = (day, time) => +new Date(`2027-03-${String(day).padStart(2, '0')}T${time}:00+01:00`);

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${SHOTS}/day-${name}.png` });
};
const says = async (el) => (await el.innerText()).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
const until = async (fn, what) => { for (const t = Date.now(); Date.now() - t < 6000; await new Promise((r) => setTimeout(r, 50))) if (await fn()) return ok(true, what); throw new Error('FAIL (timeout): ' + what); };
const card = (p) => p.getByTestId('day-together'), sheet = (p) => p.getByTestId('week-sheet'), score = (p) => p.getByTestId('score');
const week_ = (p) => p.getByTestId('week-row'), minute = (p) => p.getByTestId('sunday-minute');
/** Where the rows begin, from the top of their card: it stays the same while somebody ticks. */
const rowsAt = (p) => card(p).evaluate((el) => Math.round((el.querySelector('.day-rows').getBoundingClientRect().top - el.getBoundingClientRect().top) * 10) / 10);
/** Changes the data as another window of the app would, so that the open one hears of it. */
async function elsewhere(ctx, change, arg) {
  const q = await ctx.newPage();
  await q.goto(`${B}/privacy`);
  await q.evaluate(([f, a]) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); new Function('s', 'a', f)(s, a); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, [change, arg]);
  await q.close();
}
const pick = (p, name) => p.getByRole('button', { name, exact: true }).or(p.getByRole('radio', { name, exact: true })).first().click();
/** The number as it is read out, or 0 when the week has none yet. */
const points = async (p) => Number(/^\d+/.exec(await score(p).getAttribute('aria-label'))?.[0] ?? 0);
const row = (p, title) => card(p).getByRole('checkbox', { name: title });
/** Letters that lie outside what a quiet second line shows: in the strip cut away at its start, or past its end (MetaLine). */
const cut = (p) => p.evaluate(() => [...document.querySelectorAll('.meta-line')].filter((el) => el.offsetParent).flatMap((el) => {
  const room = el.getBoundingClientRect(), from = room.left + 0.85 * parseFloat(getComputedStyle(el).fontSize), to = room.right + 2, walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), bad = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.parentElement.closest('.meta-dot')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    if ([...range.getClientRects()].some((r) => r.width > 1 && (r.left < from - 1 || r.right > to))) bad.push(n.data.slice(0, 40));
  }
  return bad;
}));
/** What is wider than its room or cut away. */
const tight = async (p) => [
  ...await p.evaluate(() => [...document.querySelectorAll('[data-testid="day-together"], [data-testid="week-sheet"]')].flatMap((box) => [...box.querySelectorAll('button, label, .astryx-text, .score-n, .score-words, .score-head')])
    .filter((el) => el.offsetParent && [el, ...el.querySelectorAll('*')].some((x) => !x.closest('.sr-only') && x.clientWidth > 1 && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible')).map((el) => el.innerText.slice(0, 40))),
  ...await cut(p), ...(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth) ? ['the page'] : []),
];

async function open(b, opts, lang, now = NOW) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage(), errors = [], sent = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));
  await p.clock.install({ time: new Date(now) }); // it goes on from there: which tick came last is told by its time
  await p.goto(`${B}/app`);
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  if (lang) await p.evaluate((l) => { const x = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...x, language: l })); }, lang);
  return { ctx, p, errors, sent };
}

const TITLES = ['Water the plants', 'Take the bins out', 'Dinner at ours', 'Buy a present'];
/** Home with Jamie: a task of mine and one of Jamie's for today, two things to buy; optionally last night's dinner and a history. */
async function seed(p, { asked = false, on = false, history = [], more = 0, keep = false } = {}) {
  await p.evaluate(([titles, o, t]) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id, now = Date.now();
    if (!o.keep) { s.tasks = []; s.shopping = []; s.events = []; s.activity = []; }
    const task = (id, title, over = {}) => s.tasks.push({ id, spaceId: home, title, due: '2027-03-10', done: false, createdAt: now - 1000, ...over });
    task('d0', titles[0], { assignee: 'me' }); task('d1', titles[1], { assignee: 'demo-jamie' });
    task('d9', titles[3], { assignee: 'me', private: true });
    for (let i = 0; i < o.more; i++) task(`m${i}`, `One more thing ${i + 1}`);
    s.shopping.push({ id: 's0', spaceId: home, title: 'Milk', done: false, createdAt: now }, { id: 's1', spaceId: home, title: 'Bread', done: false, createdAt: now + 1 });
    if (o.asked) s.events.push({ id: 'p0', spaceId: home, title: titles[2], start: t.seven, end: t.ten, allDay: false });
    if (o.on) s.events.push({ id: 'p1', spaceId: home, title: 'Climbing', start: now - 1800e3, end: now + 3600e3, allDay: false });
    o.history.forEach(([list, action, when, by = 'me', was], i) => s.activity.push({ id: `h${i}`, spaceId: home, list, itemId: `h${i}`, title: list === 'plans' ? 'Plan' : 'Thing', action, by, at: when, ...(was ? { was: new Date(was).toISOString() } : {}) }));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, [TITLES, { asked, on, history, more, keep }, { seven: at(9, '19:00'), ten: at(9, '22:00') }]);
  await p.reload();
  await p.waitForSelector('main .today-widget');
}

async function off(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { asked: true });
  ok(!(await card(p).count()) && !(await score(p).count()) && !(await p.getByText(/today together|points? together/i).count()), 'a normal build says nothing of it');
  ok(await p.getByTestId('kept-prompt').isVisible() && await p.getByRole('checkbox', { name: TITLES[0] }).isVisible(), 'and asks about the plan and lists the tasks as before');
  await p.goto(`${B}/app/settings`);
  ok(await p.getByRole('switch', { name: 'Logging streak' }).count() === 1 && !(await p.getByRole('switch', { name: 'Show the score on Today' }).count()), 'Settings too');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Ticking things off: the number climbs by one, once, and an un-tick takes back just that. */
async function ticks(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p);
  await card(p).waitFor();
  ok(/Tick things off together and your week fills up\./.test(await says(score(p))) && await points(p) === 0 && !/\b0\b/.test(await says(score(p))), 'before anything is ticked: an invitation, no nought');
  const text = await says(card(p));
  ok(text.indexOf(TITLES[0]) > 0 && text.indexOf(TITLES[0]) < text.indexOf(TITLES[1]) && /Jamie/.test(text) && /Milk/.test(text), 'what is to be done today: mine, then Jamie’s, then the shopping');
  ok(!text.includes(TITLES[3]), 'what only I can see is not among what we share');
  ok(!/today/i.test(text.replace(/^Today together/, '')), 'no row says "today": all of them are');
  ok(await p.getByRole('checkbox', { name: TITLES[0] }).count() === 1 && await p.getByRole('checkbox', { name: 'Milk' }).count() === 1, 'and each stands on Today once');
  await shot(p, 'start');

  await row(p, TITLES[0]).click();
  await until(async () => await points(p) === 1, 'a task ticked off: 1 point');
  await row(p, 'Milk').click();
  await until(async () => await points(p) === 2, 'something bought: 2');
  ok(/points together this week/.test(await says(score(p))), 'said in words under it');
  await p.waitForTimeout(1600);
  ok(!(await row(p, TITLES[0]).count()) && !(await row(p, 'Milk').count()), 'what is done leaves the card');
  await p.getByRole('button', { name: 'Undo' }).last().click();
  await until(async () => await points(p) === 1 && await row(p, 'Milk').count() === 1, 'Undo: the milk is on the list again and only its point is gone');
  await row(p, 'Milk').click();
  await until(async () => await points(p) === 2, 'ticked again: counted once');
  await p.reload();
  await card(p).waitFor();
  ok(await points(p) === 2, 'and it is still there after a reload');
  await shot(p, 'two');
  // The rest of the day: nothing left to do, the week stays.
  await row(p, TITLES[1]).click();
  await row(p, 'Bread').click();
  await until(async () => await points(p) === 4, 'Jamie’s task counts for both of us like mine');
  await p.waitForTimeout(1600);
  ok(!(await card(p).getByRole('checkbox').count()) && await score(p).isVisible(), 'a day with nothing left: the week alone');
  await shot(p, 'done');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** "Did it happen?" in the card: 30 for a yes, nothing taken for moved or not; changed and taken back on the sheet. */
async function plans(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { asked: true, history: [['tasks', 'done', at(8, '10:00')], ['tasks', 'done', at(9, '10:00'), 'demo-jamie']] });
  const asked = card(p).getByTestId('day-asked');
  await asked.waitFor();
  ok(/Did “Dinner at ours” happen\?/.test(await says(asked)) && !(await p.getByTestId('kept-prompt').count()), 'the question about last night stands in the card, not in one of its own');
  ok(await points(p) === 2, 'what Jamie ticked off counts as well');
  await shot(p, 'asked');
  await asked.getByRole('checkbox', { name: 'It happened: Dinner at ours' }).click();
  await until(async () => await points(p) === 32, 'it happened: 30 points');
  const said = card(p).getByTestId('day-said');
  ok(/Nice\. Time together, kept\./.test(await says(said)), 'with a kind line');
  ok((await says(score(p).locator('[data-together]'))).trim() === 'T', 'and a ring round Tuesday');
  await shot(p, 'kept');
  await said.getByRole('button', { name: 'Undo' }).click();
  await until(async () => await points(p) === 2 && await asked.count() === 1, 'Undo: asked again, the points gone');
  await asked.getByRole('button', { name: 'We moved it' }).click();
  await said.getByText('Moved, not missed.').waitFor();
  ok(await points(p) === 2, 'moved: nothing is taken away');
  await said.getByRole('button', { name: 'Undo' }).click();
  await asked.getByRole('button', { name: 'It didn’t' }).click();
  await said.getByText('No worries, it happens.').waitFor();
  ok(await points(p) === 2, 'it didn’t: nothing is taken away either');
  await said.getByRole('button', { name: 'Close' }).click();
  await until(async () => !(await said.count()) && !(await asked.count()), 'put away, and not asked again');

  await score(p).click();
  await sheet(p).getByText('How it counts').waitFor();
  const text = await says(sheet(p));
  ok(/30\s+A plan that happened/.test(text) && /1\s+A task or a chore ticked off/.test(text) && /up to 5 a day/.test(text) && /Nothing is ever taken away/.test(text), 'the sheet says how it counts');
  ok(/Dinner at ours/.test(text) && /It didn’t/.test(text), 'and what was said about the plan');
  await shot(p, 'sheet');
  await sheet(p).getByRole('button', { name: /^Change/ }).click();
  await p.getByRole('menuitem', { name: 'It happened' }).click();
  await until(async () => /32/.test(await says(sheet(p))), 'changed there: 32');
  await sheet(p).getByRole('button', { name: /^Change/ }).click();
  await p.getByRole('menuitem', { name: 'Take the answer back' }).click();
  await until(async () => /No answer yet/.test(await says(sheet(p))), 'and taken back');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(async () => await asked.count() === 1 && await points(p) === 2, 'then the card asks again');
  await asked.getByRole('button', { name: 'Not now' }).click();
  await until(async () => !(await asked.count()), 'Not now: no question');
  await p.reload();
  await card(p).waitFor();
  ok(!(await asked.count()), 'and none after a reload');
  const s = await store(p), lines = s.activity.filter((l) => l.list === 'plans');
  ok(lines.length === 7 && lines.every((l) => l.title === 'Plan' && l.by === 'me'), `what was said is kept without the plan’s name (${lines.map((l) => l.action).join(', ')})`);
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** A plan that is on: ticked where it stands. The weeks in a row, a paused week, the switch, more rows than fit. */
async function week(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  const kept = (day, month = 3) => { const start = +new Date(`2027-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T19:00:00+01:00`); return ['plans', 'kept', start + 3 * 3600e3, 'demo-jamie', start]; };
  await seed(p, { on: true, more: 5, history: [kept(17, 2), kept(24, 2), kept(3), ['tasks', 'done', at(4, '10:00')]] });
  await card(p).waitFor();
  ok(/This week/.test(await says(score(p))) && !/A new week/.test(await says(score(p))) && /3 weeks in a row/.test(await says(score(p))), 'a Wednesday with nothing yet: this week, and three behind it');
  const boxes = () => card(p).getByRole('checkbox').count();
  ok(await boxes() === 4, 'four rows');
  await card(p).getByRole('button', { name: /Show \d more/ }).focus();
  await p.keyboard.press('Enter');
  await until(async () => await boxes() > 7, 'and the rest behind one button');
  ok(await p.evaluate(() => [...document.querySelectorAll('[data-testid="day-together"] li')].findIndex((li) => li.contains(document.activeElement))) === 4, 'which hands the keyboard on to the first row it brought');
  await card(p).getByRole('checkbox', { name: 'It happened: Climbing' }).click();
  await until(async () => await points(p) === 30 && /4 weeks in a row/.test(await says(score(p))), 'the plan that is on, ticked: 30 points and the fourth week');
  await shot(p, 'climbed');

  await score(p).click();
  await sheet(p).getByRole('button', { name: 'Pause this week' }).click();
  await until(async () => /This week is paused/.test(await says(sheet(p))) && /Only for you/.test(await says(sheet(p))), 'a paused week says so, and that it is only for me');
  ok(/Your weeks in a row wait for you\./.test(await says(sheet(p))) && !/Keep one plan/.test(await says(sheet(p))), 'and asks for nothing');
  await shot(p, 'paused');
  await sheet(p).getByRole('button', { name: 'Carry on this week' }).click();
  await until(async () => /30/.test(await says(sheet(p))), 'carried on: the points were never gone');
  await sheet(p).getByRole('switch', { name: 'Show the score on Today' }).click();
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(async () => !(await score(p).count()) && await boxes() > 3, 'switched off: no number, and what is to be done stays');
  ok(/^4 weeks in a row$/.test((await says(week_(p))).trim()), 'one quiet row keeps the weeks in a row');
  await shot(p, 'no-score');
  await week_(p).click();
  await sheet(p).getByRole('button', { name: 'Pause this week' }).waitFor();
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await p.goto(`${B}/app/settings`);
  const sw = p.getByRole('switch', { name: 'Show the score on Today' });
  ok(!(await sw.isChecked()), 'Settings knows');
  await p.getByRole('switch', { name: 'Today together' }).click();
  await until(async () => !(await sw.count()), 'and offers no score for a card that is off');
  await p.getByRole('switch', { name: 'Today together' }).click();
  await sw.click();
  await p.goto(`${B}/app`);
  await score(p).waitFor();
  ok(await points(p) === 30, 'and brings it back');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** One space or all of them; a space of my own has no card; what somebody else did while the app was closed. */
async function spaces(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { history: [['tasks', 'done', at(8, '10:00')]] });
  await p.evaluate((t) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), crew = s.spaces.find((x) => x.members.length > 2);
    for (let i = 0; i < 9; i++) s.activity.push({ id: `c${i}`, spaceId: crew.id, list: 'shopping', itemId: `c${i}`, title: 'Thing', action: 'bought', by: crew.members.find((m) => m.id !== 'me').id, at: t + i });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, at(9, '11:00'));
  await p.reload();
  await card(p).waitFor();
  await until(async () => await points(p) === 6, 'nine things from one big shop count as five; with my task 6');
  ok(/in all your spaces/.test(await says(score(p))), 'and it says that all spaces are in it');
  await score(p).click();
  ok(/up to 5 a day in each space/.test(await says(sheet(p))), 'with more than one space the sheet says that each has its five');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await pick(p, 'Home');
  await until(async () => await points(p) === 1 && !/in all your spaces/.test(await says(score(p))), 'Home alone: 1');
  await pick(p, 'Personal');
  await until(async () => !(await card(p).count()), 'a space of my own has nothing together');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Sunday looks back at the same number, and pauses the week that comes. */
async function sunday(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13'], undefined, '2027-03-14T18:00:00+01:00');
  await seed(p, { history: [['tasks', 'done', at(9, '10:00')], ['tasks', 'done', at(12, '10:00')], ['plans', 'kept', at(12, '22:00'), 'me', at(12, '19:00')]] });
  await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...v, sundayMinute: true })); });
  await p.reload();
  await minute(p).waitFor();
  ok(/This week: 32 points together\./.test(await says(minute(p))) && await points(p) === 32, 'the Sunday minute and the card say the same number');
  await shot(p, 'sunday');
  await row(p, 'Milk').click();
  await until(async () => /This week: 33 points together\./.test(await says(minute(p))) && await points(p) === 33, 'also after something is ticked off under it');
  await elsewhere(ctx, 'const crew = s.spaces.find((x) => x.members.length > 2); s.activity.push({ id: "x1", spaceId: crew.id, list: "tasks", itemId: "x1", title: "Thing", action: "done", by: "me", at: a })', at(13, '10:00'));
  await until(async () => /34 points/.test(await says(minute(p))) && await points(p) === 34, 'what another window did counts in both');
  await pick(p, 'Home');
  await until(async () => /33 points/.test(await says(minute(p))) && await points(p) === 33, 'and with one space picked they agree as well');
  await pick(p, 'All spaces');
  await minute(p).getByRole('button', { name: 'Pause next week' }).click();
  await minute(p).getByText('Next week is paused').waitFor();
  ok(await points(p) === 34, 'pausing the week that comes leaves this one alone');
  await p.reload();
  await card(p).waitFor();
  await p.waitForTimeout(500);
  ok(!(await minute(p).count()), 'a paused week is left alone: the minute doesn’t come back for it');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Sunday evening before the week has its answers: no word on how it was. And with the number hidden none of the points. */
async function open_(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13'], undefined, '2027-03-14T18:00:00+01:00');
  const wants = (o) => p.evaluate((x) => { const v = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...v, sundayMinute: true, ...x })); }, o);
  await seed(p, {});
  await p.evaluate((t) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id;
    s.events.push({ id: 'lunch', spaceId: home, title: 'Sunday lunch', start: t.a, end: t.b, allDay: false }, { id: 'trip', spaceId: home, title: 'Weekend away', start: t.c, end: t.d, allDay: true });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, { a: at(14, '12:30'), b: at(14, '14:30'), c: at(13, '00:00'), d: at(15, '00:00') });
  await wants({});
  await p.reload();
  await minute(p).waitFor();
  ok(!/quiet week/i.test(await says(minute(p))), 'with a plan not answered yet the week isn’t called quiet');
  ok(!(await p.getByText('Coming up').count()), 'today’s plans don’t stand under "Coming up" as well');
  await card(p).getByTestId('day-asked').getByRole('button', { name: 'It didn’t' }).click();
  ok(!/quiet week/i.test(await says(minute(p))), 'nor while the trip is still on');
  await p.waitForTimeout(550); // as somebody who has read it: a tap sooner than that isn't for this row (see quick)
  await card(p).getByRole('checkbox', { name: 'It happened: Weekend away' }).click();
  await until(async () => /This week: 30 points together\./.test(await says(minute(p))), 'then its points');
  await wants({ score: false });
  await p.reload();
  await minute(p).waitFor();
  ok(/This week: 1 plan kept\./.test(await says(minute(p))) && !/point/.test(await says(p.locator('main'))), 'with the number hidden nobody says points');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Ticking quickly, the first time ever: nothing moves under the thumb, whatever the words above need. */
async function steady(b, lang, width) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width, height: 844 } }, lang);
  await seed(p, { more: 1 });
  await card(p).waitFor();
  await row(p, TITLES[0]).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.waitForTimeout(300);
  const out = await score(p).evaluate((el) => { const edge = el.getBoundingClientRect().right - 10, all = [...el.querySelectorAll('.score-head, .score-letter, .score-words > :first-child, svg')].map((x) => x.getBoundingClientRect());
    return [...all.filter((r) => r.right > edge).map((r) => `out by ${r.right - edge}`), ...all.slice(1, 8).filter((r) => r.left < all[0].right && r.top < all[0].bottom).map(() => 'on the words')]; });
  ok(!out.length, `${lang} ${width}: the words and all seven days stand inside the card, apart ${out.join(', ')}`);
  const monday = () => score(p).locator('.score-letter').first().evaluate((el) => Math.round(el.getBoundingClientRect().left)), first = await monday();
  const from = await rowsAt(p), second = await row(p, TITLES[1]).boundingBox(), tall = [];
  await row(p, TITLES[0]).click();
  await p.touchscreen.tap(second.x + second.width / 2, second.y + second.height / 2);
  await until(async () => await points(p) === 2, `${lang} ${width}: two quick taps are two points`);
  for (const title of ['Milk', 'Bread', 'One more thing 1']) { await row(p, title).click(); tall.push(await rowsAt(p).catch(() => from)); }
  ok(tall.every((y) => y === from), `${lang} ${width}: the rows stay where they are (${from} ${tall.join(' ')})`);
  ok(await monday() === first, `${lang} ${width}: and so do the days`);
  await p.getByTestId('undo-toast').or(p.locator('.astryx-toast')).getByRole('button').first().click().catch(() => {});
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** One question for one plan, and the next one when its time comes; what others say of it; a plan over several days. */
async function asks(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { asked: true, on: true });
  await p.evaluate((t) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id, crew = s.spaces.find((x) => x.members.length > 2).id;
    s.events.push({ id: 'mum', spaceId: home, title: 'Mum is here', start: t.a, end: t.b, allDay: false }, { id: 'late', spaceId: home, title: 'Night train', start: t.c, end: t.d, allDay: false }, { id: 'quiz', spaceId: crew, title: 'Quiz night', start: t.e, end: t.f, allDay: false });
    s.activeSpaceId = home; s.tasks = []; s.shopping = [];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, { a: at(10, '08:00'), b: at(13, '14:32'), c: at(10, '23:30'), d: at(12, '18:30'), e: at(9, '20:00'), f: at(9, '23:00') });
  await p.reload();
  await card(p).waitFor();
  ok(/Until Sat 14:32/.test(await says(card(p))) && (/Wed 23:30 – Fri 18:30/.test(await says(card(p))) || await p.getByText('Night train').count() > 0), 'a plan over several days says on which day it ends');
  const old = p.getByTestId('kept-prompt'), asked = card(p).getByTestId('day-asked'), said = card(p).getByTestId('day-said');
  ok(/Quiz night/.test(await says(old)), 'a plan of a space that isn’t in view is asked about in a card of its own');
  ok(/Dinner at ours/.test(await says(asked)), 'and this space’s in its card');
  await pick(p, 'All spaces');
  await until(async () => /Quiz night/.test(await says(asked)) && !(await old.count()), 'with all spaces in view it is asked once, in the card');
  await pick(p, 'Home');
  await until(async () => /Dinner at ours/.test(await says(asked)), 'back to one');
  await old.getByRole('button', { name: 'Not now' }).click();

  // Two plans are on: the one that is ticked stays where it stands, and says which it is.
  const order = async () => { const t = await says(card(p)); return ['Dinner at ours', 'Mum is here', 'Climbing'].map((x) => t.indexOf(x)); };
  await card(p).getByRole('checkbox', { name: 'It happened: Climbing' }).click();
  await said.waitFor();
  const o = await order();
  ok(o[0] >= 0 && o[0] < o[1] && o[1] < o[2], `ticked, Climbing stays third and keeps its name (${o.join(', ')})`);
  await shot(p, 'two-on');
  // Jamie knows better.
  const was = await store(p).then((s) => s.events.find((e) => e.id === 'p1').start);
  await elsewhere(ctx, 's.activity.push({ id: "j1", spaceId: a.home, list: "plans", itemId: "p1", title: "Plan", action: "missed", was: new Date(a.was).toISOString(), by: "demo-jamie", at: Date.now() + 1e10 && a.at })', { was, at: await p.evaluate(() => Date.now() + 60_000), home: await store(p).then((s) => s.events.find((e) => e.id === 'p1').spaceId) });
  await until(async () => !(await said.count()) && /Climbing\s+It didn’t\s*·?\s*Jamie/.test(await says(card(p))), 'somebody says otherwise: the row says what stands now, and who said it');
  await card(p).getByRole('listitem').filter({ hasText: 'Climbing' }).getByRole('button', { name: 'Close' }).click();

  // The next question comes when its plan is over, not in the place of the last one.
  await asked.getByRole('checkbox', { name: 'It happened: Dinner at ours' }).click();
  await said.getByRole('button', { name: 'Close' }).click();
  await p.waitForTimeout(400);
  ok(!(await asked.count()), 'answered and put away: no other question in its place');
  await p.clock.fastForward(3 * 86_400_000);
  await p.clock.runFor(120_000);
  await until(async () => /Did “(Mum is here|Night train)” happen/.test(await says(card(p))), 'three days on, still open: the plan that ended meanwhile is asked about');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** The very first days: the way to the week page stays, a card you are adding things in too; and the number is said once. */
async function first(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { asked: true });
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.tasks = []; s.shopping = []; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await p.reload();
  await card(p).getByTestId('day-asked').getByRole('button', { name: 'It didn’t' }).click();
  await card(p).getByTestId('day-said').getByRole('button', { name: 'Close' }).click();
  await p.reload();
  await score(p).waitFor();
  await score(p).click();
  ok(/Dinner at ours/.test(await says(sheet(p))) && await sheet(p).getByRole('button', { name: /^Change/ }).count() === 1, 'a first plan that didn’t happen: the answer can still be changed');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  // Shopping, one suggestion after another.
  const ideas = p.getByLabel('Often bought'), names = (await ideas.getByRole('button').allInnerTexts()).map((x) => x.trim()).slice(0, 2);
  await ideas.getByRole('button', { name: names[0], exact: true }).click();
  await until(async () => await row(p, names[0]).count() === 1, `a suggestion (${names[0]}) goes on the list in the card above`);
  ok(await ideas.isVisible() && await ideas.getByRole('button', { name: names[1], exact: true }).isVisible(), `and the next one (${names[1]}) is still there to tap`);
  await ideas.getByRole('button', { name: names[1], exact: true }).click();
  await until(async () => await row(p, names[1]).count() === 1, 'so both are on it');
  const heard = () => p.evaluate(() => document.querySelector('[data-testid="day-together"] > .sr-only[role="status"]').textContent);
  await row(p, names[0]).click();
  await until(async () => /^1 point together/.test(await heard()), 'the number is said once to somebody who can’t see it');
  await until(async () => await heard() === '', 'and is gone before it could be an old one');
  // Paused without weeks in a row: nothing waits.
  await score(p).click();
  await sheet(p).getByRole('button', { name: 'Pause this week' }).click();
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  ok(/Every Monday starts a new week\./.test(await says(score(p))) && !/wait for you/.test(await says(score(p))), 'a paused week promises no weeks to somebody who has none');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

async function fits(b, lang, width = 320, textSize = undefined) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width, height: width === 320 ? 640 : 844 } }, lang);
  await seed(p, { asked: true, on: true, history: [...Array.from({ length: 12 }, (_, i) => ['tasks', 'done', at(8, '10:00') + i]), ...[17, 24].map((d) => { const s = +new Date(`2027-02-${d}T19:00:00+01:00`); return ['plans', 'kept', s + 3 * 3600e3, 'me', s]; }), ['plans', 'kept', at(3, '22:00'), 'me', at(3, '19:00')]] });
  await p.evaluate(() => { // a link as a title: nothing in it to break at
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    for (const x of [...s.tasks, ...s.events]) if (['d0', 'p0', 'p1'].includes(x.id)) x.title = `https://example.com/${x.id}/4f8a2c77d1e94b5e9c0d1b6a3f5e7788`;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  if (textSize) await p.evaluate((v) => { const x = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...x, textSize: v })); }, textSize);
  await p.reload();
  await card(p).waitFor();
  const check = async (what) => {
    await p.waitForTimeout(500);
    await shot(p, `${lang}-${width}${textSize ? '-large' : ''}-${what.replace(/ /g, '-')}`);
    const c = await tight(p);
    ok(!c.length, `${lang}: ${what} fits ${width} px ${c.join(' | ')}`);
  };
  const english = /together|week|happen|moved|points?\b|ticked|until|answer/i;
  const own = async (el) => (await says(el)).replace(/https?:\S+/g, '');
  await card(p).scrollIntoViewIfNeeded();
  await check('the card');
  ok(!english.test(await own(card(p))), `${lang}: nothing in English`);
  await card(p).getByTestId('day-asked').getByRole('checkbox').click();
  await card(p).getByTestId('day-said').waitFor();
  await check('the answer');
  await score(p).click();
  await sheet(p).waitFor();
  await check('the sheet');
  if (textSize && width === 320) { // the word that says which week is the last one on the button
    const pause = sheet(p).getByRole('button').last();
    await pause.click();
    await check('the sheet of a paused week');
    await p.keyboard.press('Escape');
    await sheet(p).waitFor({ state: 'hidden' });
    await check('the card of a paused week');
    await score(p).click();
    await pause.click();
  }
  if (textSize) { // the phone's own setting on top: now the second lines break
    await p.evaluate(() => document.documentElement.style.setProperty('font-size', '150%', 'important'));
    const c = await cut(p);
    ok(!c.length, `${lang}: with still larger text its second lines keep their first letters ${c.join(' | ')}`);
  }
  ok(!english.test(await own(sheet(p))), `${lang}: nor on the sheet`);
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** With the largest text a phone offers here: a quiet second line that breaks keeps its first letters. */
const large = (b, lang, width = 390) => fits(b, lang, width, 'xl');
const prefs = (p, o) => p.evaluate((x) => { const v = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...v, ...x })); }, o);
/** Plans at Home, straight into the data: [id, title, start, end, over]. */
const plansAt = (p, list) => p.evaluate((all) => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1')), spaceId = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id;
  for (const [id, title, start, end, over] of all) s.events.push({ id, spaceId, title, start, end, allDay: false, ...over });
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
}, list);
const when = (iso) => +new Date(iso);
/** A plan that happened on that evening, as one line of history. */
const evening = (iso) => ['plans', 'kept', when(`${iso}T22:00:00+01:00`), 'me', when(`${iso}T19:00:00+01:00`)];

/** An answer brings room for what follows it: the card goes with its rows, and a quick next tap does nothing it wasn't meant for. */
async function quick(b, width) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width, height: 844 } });
  await seed(p, { asked: true, on: true });
  await card(p).waitFor();
  const box = row(p, 'It happened: Dinner at ours'), next = row(p, TITLES[0]);
  await next.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.waitForTimeout(300);
  /** For half a second, on every frame: how far the card's edge is from the end of what is in it. */
  const edge = (act) => Promise.all([p.evaluate(() => new Promise((done) => {
    const el = document.querySelector('.day-rows').parentElement, from = performance.now(), off = [];
    const look = () => { off.push(Math.abs(el.parentElement.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom)); if (performance.now() - from < 700) requestAnimationFrame(look); else done(Math.round(Math.max(...off))); };
    look();
  })), act()]).then(([n]) => n);
  const spot = await next.boundingBox(), tap = () => p.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2);
  ok(await edge(async () => { await box.click(); await p.waitForTimeout(100); await tap(); }) <= 2, `${width}: "It happened": the card's edge goes with its rows`);
  ok(new URL(p.url()).pathname === '/app' && !(await p.getByRole('dialog').count()), 'a quick tap where the next box stood opens nothing');
  ok(await points(p) === 30 && await next.count() === 1 && await row(p, 'It happened: Climbing').count() === 1, 'and ticks nothing it wasn’t meant for');
  ok(await edge(() => card(p).getByTestId('day-said').getByRole('button', { name: 'Undo' }).click()) <= 2, 'Undo: the edge goes with them too');
  await next.click();
  await until(async () => await points(p) === 1, 'after that moment the next box is ticked as ever');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** A slip while another question is open, and a plan that gets a new time while Today is open: each is asked about in its turn. */
async function again(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { asked: true });
  await plansAt(p, [['tea', 'Tea', at(10, '14:00'), at(10, '15:02')]]);
  await p.reload();
  const said = card(p).getByTestId('day-said'), asked = (title) => card(p).getByTestId('day-asked').filter({ hasText: title });
  await row(p, 'It happened: Tea').click();
  await said.waitFor();
  await p.clock.runFor(5 * 60_000); // Tea is over; last night's dinner has no answer yet
  await said.getByRole('button', { name: 'Undo' }).click();
  await until(async () => await asked('Tea').count() === 1 && await asked('Dinner at ours').count() === 1, 'an answer that was a slip: asked about again, also beside another question');
  await asked('Tea').getByRole('button', { name: 'We moved it' }).click();
  await said.getByRole('button', { name: 'Close' }).click();
  await asked('Dinner at ours').getByRole('button', { name: 'Not now' }).click();
  await until(async () => !(await card(p).getByTestId('day-asked').count()), 'both put away');
  await elsewhere(ctx, 'const e = s.events.find((x) => x.id === "tea"); e.start = a[0]; e.end = a[1];', [at(10, '16:00'), at(10, '17:00')]);
  await p.clock.fastForward(2 * 3600_000);
  await p.clock.runFor(61_000);
  await until(async () => await asked('Tea').count() === 1 && !(await asked('Dinner at ours').count()), 'its new time is over too: asked about once more, and only that one');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Two weeks away together after three weeks in a row: they hold all the time, the points are found, nobody calls it quiet. */
async function away(b) {
  const trip = [['trip', 'Holiday', when('2027-02-27T08:00:00+01:00'), at(14, '15:00')]], before = ['2027-02-03', '2027-02-10', '2027-02-17'].map(evening);
  const start = async (now, history = before, plans = trip) => {
    const x = await open(b, devices['iPhone 13'], undefined, now);
    await seed(x.p, { history });
    await plansAt(x.p, plans);
    await prefs(x.p, { sundayMinute: true, work: 'shifts' });
    await x.p.reload();
    await card(x.p).waitFor();
    return x;
  };
  const a = await start('2027-03-08T09:00:00+01:00');
  ok(/3 weeks in a row/.test(await says(score(a.p))), 'away for the second week, nothing said yet: the weeks in a row are there');
  await a.ctx.close();

  const { ctx, p, errors } = await start('2027-03-14T18:00:00+01:00');
  ok(!/quiet week|No plan was kept/i.test(await says(minute(p))), 'back on Sunday evening: no word on a quiet week');
  await card(p).getByRole('checkbox', { name: 'It happened: Holiday' }).click();
  const said = card(p).getByTestId('day-said');
  await until(async () => /22\D+28 Feb: 30 points\./.test(await says(said)), 'the answer says which week the points went to');
  ok(/4 weeks in a row/.test(await says(card(p))) && /This week: 1 plan kept\./.test(await says(minute(p))), 'the holiday counts as one, and the minute knows it was this week too');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();

  // Last week had points and no plan: it wasn't quiet. With a plan nobody has answered yet nothing is said about it.
  const ticked = [...['2027-02-17', '2027-02-24'].map(evening), ['tasks', 'done', at(3, '10:00')], ['tasks', 'done', at(4, '10:00')]];
  const c = await start('2027-03-08T09:00:00+01:00', ticked, []);
  ok(/Last week: 2 points together\. No plan was kept last week, so your streak waited\./.test(await says(minute(c.p))), 'a week with points and no plan is told as that');
  await score(c.p).click();
  ok(/No plan was kept last week/.test(await says(sheet(c.p))) && !/quiet, so/.test(await says(sheet(c.p))), 'the week page as well');
  await c.ctx.close();
  const d = await start('2027-03-08T09:00:00+01:00', ticked, [['film', 'Cinema', at(6, '19:00'), at(6, '21:00')]]);
  ok(/Did “Cinema” happen/.test(await says(card(d.p))) && !/No plan was kept/.test(await says(minute(d.p))), 'while Cinema is still asked about nobody says that');
  await score(d.p).click();
  ok(/No answer yet/.test(await says(sheet(d.p))) && !/No plan was kept/.test(await says(sheet(d.p))), 'nor on the week page');
  await d.ctx.close();
  // The number hidden, on a Monday: what was kept last week was kept last week. And a pause that is taken back.
  const e = await start('2027-03-08T09:00:00+01:00', [evening('2027-03-03'), evening('2027-03-05')], []);
  await prefs(e.p, { score: false });
  await e.p.reload();
  await minute(e.p).waitFor();
  ok(/Last week: 2 plans kept\./.test(await says(minute(e.p))), 'on a Monday last week’s plans are last week’s');
  await minute(e.p).getByRole('button', { name: 'Pause this week' }).click();
  await minute(e.p).getByText('Paused for this week').waitFor();
  await week_(e.p).click();
  await sheet(e.p).getByRole('button', { name: 'Carry on this week' }).click();
  await sheet(e.p).getByRole('button', { name: 'Close' }).click();
  await until(async () => /Last week: 2 plans kept\./.test(await says(minute(e.p))) && !/Paused/.test(await says(minute(e.p))), 'carried on in the week page: the minute asks again');
  await e.ctx.close();
}

/** On a computer: the words on one line, the arrow at the end, a round frame for the keyboard, which keeps its place. */
async function wide(b) {
  const { ctx, p, errors } = await open(b, { viewport: { width: 1280, height: 900 } });
  await seed(p, { asked: true, history: ['2027-02-24', '2027-03-03'].map(evening) });
  await card(p).waitFor();
  const y = (el) => el.evaluate((x) => x.getBoundingClientRect().bottom), end = async () => Math.round(await card(p).evaluate((x) => x.querySelector('.day-rows').getBoundingClientRect().right) - await score(p).or(week_(p)).locator('svg').last().evaluate((x) => x.getBoundingClientRect().right));
  const low = await y(score(p).locator('.score-days'));
  ok(low - await y(score(p).locator('.score-words > :first-child')) < 8, 'before the first tick the weeks in a row stand on the line of the days');
  ok(await end() < 24, 'the arrow stands at the end of the row');
  const round = () => score(p).or(week_(p)).evaluate((x) => getComputedStyle(x).borderTopLeftRadius === getComputedStyle(x.closest('.astryx-card') ?? x.parentElement.parentElement).borderTopLeftRadius && parseFloat(getComputedStyle(x).borderTopLeftRadius) > 10);
  ok(await round(), 'the frame of the keyboard follows the card’s corners');
  const at_ = () => p.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  for (const [from, to] of [['score', 'week-row'], ['week-row', 'score']]) {
    await p.getByTestId(from).focus();
    await p.keyboard.press('Enter');
    await sheet(p).waitFor();
    await sheet(p).getByRole('switch', { name: 'Show the score on Today' }).focus();
    await p.keyboard.press('Space');
    await p.keyboard.press('Escape');
    await until(async () => await at_() === to, `switched ${to === 'score' ? 'on' : 'off'} with the keyboard: it carries on at the row that is there now`);
    ok(await end() < 24 && await round(), 'whose arrow and frame are in their place');
  }
  const left = await sheetLeft(p);
  ok(Math.abs(left[0] - left[1]) <= 1, `on the week page the plans begin where their heading does (${left.join(', ')})`);
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}
async function sheetLeft(p) {
  await score(p).click();
  await sheet(p).locator('.week-plans').waitFor();
  await p.waitForTimeout(500);
  return sheet(p).evaluate((el) => { const x = (n) => { const r = document.createRange(); r.selectNodeContents(n); return Math.round(r.getBoundingClientRect().left); };
    return [x([...el.querySelectorAll('h3')].find((h) => /happen/.test(h.innerText))), x(el.querySelector('.week-plans .astryx-text'))]; });
}

/** Nobody has joined yet: there is no card, and the weeks in a row stay where they were. */
async function alone(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { history: ['2027-02-17', '2027-02-24', '2027-03-03'].map(evening) });
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.spaces = s.spaces.map((x) => ({ ...x, members: x.members.filter((m) => m.id === 'me') })); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await p.reload();
  await p.getByTestId('streak').waitFor();
  ok(/3 weeks in a row/.test(await says(p.getByTestId('streak'))) && !(await card(p).count()), 'nobody has joined: no card, and the weeks in a row stand on Today as before');
  ok(!(await news(p)).includes('Today together'), 'nor does What’s new speak of the card');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** The titles What's new goes through, for somebody who had the version before this card. */
async function news(p) {
  await p.evaluate(() => localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '0.8.0' })));
  await p.reload();
  const step = p.locator('.guide-card'), titles = [];
  await step.waitFor();
  for (; await step.count(); await p.waitForTimeout(700)) { titles.push((await step.getByRole('heading').innerText()).trim()); await step.getByRole('button').last().click(); }
  return titles;
}

/** Put away in the arrangement of Today (Pro): the weeks in a row have their own row again, as where nobody has joined. */
async function hidden(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { history: ['2027-02-17', '2027-02-24', '2027-03-03'].map(evening) });
  ok((await news(p)).includes('Today together'), 'with somebody else in a space What’s new shows the card');
  ok(await card(p).isVisible() && !(await p.getByTestId('streak').count()), 'the weeks in a row stand on the card, once');
  await ctx.addInitScript(() => { window.process = { env: { NEXT_PUBLIC_PRO_PREVIEW: '1' } }; }); // Pro, which this build left open
  const all = ['next', 'day', 'tonight', 'upcoming', 'polls', 'tasks', 'chores', 'shopping', 'balances', 'together', 'shifts', 'photos', 'budget', 'reminders'];
  await prefs(p, { todayLayout: { order: all, hidden: all.filter((x) => x !== 'balances') } });
  await p.reload();
  await p.getByTestId('streak').waitFor();
  ok(/3 weeks in a row/.test(await says(p.getByTestId('streak'))) && !(await card(p).count()), 'the card switched off: they have their own row again');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Two windows of one browser: a week paused in one is paused in the other at once. */
async function two(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p, { history: [['tasks', 'done', at(9, '10:00')]] });
  const q = await ctx.newPage();
  await q.clock.install({ time: new Date(NOW) });
  await q.goto(`${B}/app`);
  await score(q).click();
  await sheet(q).getByRole('button', { name: 'Pause this week' }).click();
  await until(async () => /This week is paused/.test(await says(score(p))), 'paused in one window, and the other one says so');
  await sheet(q).getByRole('button', { name: 'Carry on this week' }).click();
  await until(async () => !/paused/.test(await says(score(p))) && await points(p) === 1, 'and goes on in both');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** The month looks back: a holiday of whole days has no hours, and an evening I couldn't come to isn't mine. */
async function month(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13'], undefined, '2027-04-01T10:00:00+02:00');
  await seed(p, {});
  await plansAt(p, [['trip', 'Holiday', at(6, '00:00'), at(22, '00:00'), { allDay: true }], ['quiz', 'Quiz night', at(3, '18:00'), at(3, '23:00'), { rsvp: { me: 'no' } }]]);
  await p.evaluate((t) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')), spaceId = s.events.find((e) => e.id === 'trip').spaceId, line = (itemId, was, by) => ({ id: `r${itemId}`, spaceId, list: 'plans', itemId, title: 'Plan', action: 'kept', was: new Date(was).toISOString(), by, at: t.told });
    s.activity.push(line('trip', t.trip, 'me'), line('quiz', t.quiz, 'demo-jamie')); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, { trip: at(6, '00:00'), quiz: at(3, '18:00'), told: at(22, '10:00') });
  await p.reload();
  const recap = p.getByTestId('month-recap');
  await recap.waitFor();
  const text = await says(recap);
  ok(/1 plan together\s*·\s*1 kept/.test(text) && !/\d h /.test(text), `one plan together, and no "0 h" (${text.split('\n')[1]})`);
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const only = process.env.DAY_ONLY;
  if (process.env.DAY_OFF) await off(b);
  else if (only === 'fits') await Promise.all(['cs', 'pl', 'uk', 'bg'].map((l) => fits(b, l)));
  else if (only === 'steady') await Promise.all([['en', 390], ['cs', 390], ['pl', 320], ['uk', 320], ['bg', 320], ['en', 1280]].map(([l, w]) => steady(b, l, w)));
  else if (only === 'large') for (const w of [390, 320]) await Promise.all(['cs', 'pl', 'uk', 'bg'].map((l) => large(b, l, w)));
  else if (only === 'quick') for (const w of [390, 320, 1280]) await quick(b, w);
  else if (only) await ({ ticks, plans, week, spaces, sunday, open: open_, asks, first, again, away, wide, month, alone, hidden, two })[only](b);
  else {
    await Promise.all([ticks(b), plans(b), week(b)]);
    await Promise.all([spaces(b), sunday(b), fits(b, 'cs'), fits(b, 'pl')]);
    await Promise.all([fits(b, 'uk'), fits(b, 'bg'), fits(b, 'cs', 390)]);
    await Promise.all([open_(b), asks(b), first(b)]);
    await Promise.all([steady(b, 'en', 390), steady(b, 'cs', 390), steady(b, 'pl', 320)]);
    await Promise.all([steady(b, 'uk', 320), steady(b, 'bg', 320), steady(b, 'en', 1280)]);
    for (const w of [390, 1280]) await quick(b, w); // alone: what it looks at is over in half a second
    await Promise.all([again(b), away(b), wide(b), month(b), alone(b)]);
    for (const w of [390, 320]) await Promise.all(['cs', 'pl', 'uk', 'bg'].map((l) => large(b, l, w)));
    await Promise.all([hidden(b), two(b)]);
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
