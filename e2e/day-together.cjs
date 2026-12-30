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
/** The number as it is read out, or 0 when the week has none yet. */
const points = async (p) => Number(/^\d+/.exec(await score(p).getAttribute('aria-label'))?.[0] ?? 0);
const row = (p, title) => card(p).getByRole('checkbox', { name: title });
/** Letters that lie in the strip a quiet second line cuts away at its start (MetaLine). */
const cut = (p) => p.evaluate(() => [...document.querySelectorAll('.meta-line')].filter((el) => el.offsetParent).flatMap((el) => {
  const from = el.getBoundingClientRect().left + 0.85 * parseFloat(getComputedStyle(el).fontSize), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), bad = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.parentElement.closest('.meta-dot')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    if ([...range.getClientRects()].some((r) => r.width > 1 && r.left < from - 1)) bad.push(n.data.slice(0, 40));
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
  ok(/A new week/.test(await says(score(p))) && /3 weeks in a row/.test(await says(score(p))), 'a week with nothing yet: a new one, and three behind it');
  const boxes = () => card(p).getByRole('checkbox').count();
  ok(await boxes() === 4, 'four rows');
  await card(p).getByRole('button', { name: /Show \d more/ }).click();
  await until(async () => await boxes() > 7, 'and the rest behind one button');
  await card(p).getByRole('checkbox', { name: 'It happened: Climbing' }).click();
  await until(async () => await points(p) === 30 && /4 weeks in a row/.test(await says(score(p))), 'the plan that is on, ticked: 30 points and the fourth week');
  await shot(p, 'climbed');

  await score(p).click();
  await sheet(p).getByRole('button', { name: 'Pause this week' }).click();
  await until(async () => /This week is paused/.test(await says(sheet(p))) && /Only for you/.test(await says(sheet(p))), 'a paused week says so, and that it is only for me');
  await shot(p, 'paused');
  await sheet(p).getByRole('button', { name: 'Carry on this week' }).click();
  await until(async () => /30/.test(await says(sheet(p))), 'carried on: the points were never gone');
  await sheet(p).getByRole('switch', { name: 'Show the score on Today' }).click();
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(async () => !(await score(p).count()) && await boxes() > 3, 'switched off: no number, and what is to be done stays');
  await p.goto(`${B}/app/settings`);
  const sw = p.getByRole('switch', { name: 'Show the score on Today' });
  ok(!(await sw.isChecked()), 'Settings knows');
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
  await p.getByRole('button', { name: 'Home', exact: true }).or(p.getByRole('radio', { name: 'Home', exact: true })).first().click();
  await until(async () => await points(p) === 1 && !/in all your spaces/.test(await says(score(p))), 'Home alone: 1');
  await p.getByRole('button', { name: 'Personal', exact: true }).or(p.getByRole('radio', { name: 'Personal', exact: true })).first().click();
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
  const minute = p.getByTestId('sunday-minute');
  await minute.waitFor();
  ok(/This week: 32 points together\./.test(await says(minute)) && await points(p) === 32, 'the Sunday minute and the card say the same number');
  await shot(p, 'sunday');
  await minute.getByRole('button', { name: 'Pause next week' }).click();
  await minute.getByText('Next week is paused').waitFor();
  ok(await points(p) === 32, 'pausing the week that comes leaves this one alone');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

async function fits(b, lang, width = 320) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width, height: width === 320 ? 640 : 844 } }, lang);
  await seed(p, { asked: true, on: true, history: [...Array.from({ length: 12 }, (_, i) => ['tasks', 'done', at(8, '10:00') + i]), ...[17, 24].map((d) => { const s = +new Date(`2027-02-${d}T19:00:00+01:00`); return ['plans', 'kept', s + 3 * 3600e3, 'me', s]; }), ['plans', 'kept', at(3, '22:00'), 'me', at(3, '19:00')]] });
  await p.evaluate(() => { // a link as a title: nothing in it to break at
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    for (const x of [...s.tasks, ...s.events]) if (['d0', 'p0', 'p1'].includes(x.id)) x.title = `https://example.com/${x.id}/4f8a2c77d1e94b5e9c0d1b6a3f5e7788`;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await card(p).waitFor();
  const check = async (what) => {
    await p.waitForTimeout(500);
    await shot(p, `${lang}-${width}-${what.replace(/ /g, '-')}`);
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
  ok(!english.test(await own(sheet(p))), `${lang}: nor on the sheet`);
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const only = process.env.DAY_ONLY;
  if (process.env.DAY_OFF) await off(b);
  else if (only === 'fits') await Promise.all(['cs', 'pl', 'uk', 'bg'].map((l) => fits(b, l)));
  else if (only) await ({ ticks, plans, week, spaces, sunday })[only](b);
  else {
    await Promise.all([ticks(b), plans(b), week(b)]);
    await Promise.all([spaces(b), sunday(b), fits(b, 'cs'), fits(b, 'pl')]);
    await Promise.all([fits(b, 'uk'), fits(b, 'bg'), fits(b, 'cs', 390)]);
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
