// WCW-226: a screen says the important thing before you open or scroll anything.
//   Today: the line under the greeting is what today holds. Spaces: each space says what is next in it.
//   Calendar: marks on the days, and the whole month one tap away, remembered. Find time: times that
//   aren't sure are folded. Costs: a group settles up in one line each, balances behind one row.
//   On a computer the side bar stays on the screen. Nothing runs off a 320 px phone in any language.
//   BASE_URL=http://localhost:3000 node e2e/glance.cjs
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const LANGS = ['en', ...fs.readdirSync(path.join(__dirname, '../src/lib/i18n/messages')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()];
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

/** The demo on a Wednesday afternoon, with only the plans, to-dos and votes a step gives it. */
async function open(b, lang = 'en', width = 390) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height: 780 }, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-23T14:00:00+01:00'));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  const ids = await p.evaluate((lang) => {
    localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: lang }));
    const spaces = JSON.parse(localStorage.getItem('wcw-data-v1')).spaces;
    return { home: spaces.find((s) => s.kind === 'household').id, crew: spaces.find((s) => s.members.length > 2).id, own: spaces.find((s) => s.members.length === 1).id };
  }, lang);
  return { ctx, p, errors, ids };
}

/** plans: [space, title, day, from, to]; todos: [space, title, day]; votes: [space, question, day]. */
const give = (p, { plans = [], todos = [], votes = [] }) => p.evaluate(({ plans, todos, votes }) => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const at = (day, time) => new Date(`${day}T${time}:00+01:00`).getTime();
  s.activeSpaceId = null;
  s.events = plans.map(([spaceId, title, day, from, to], i) => ({ id: `g-plan-${i}`, spaceId, title, start: at(day, from), end: at(day, to), allDay: false }));
  s.tasks = todos.map(([spaceId, title, due], i) => ({ id: `g-todo-${i}`, spaceId, title, due, done: false, createdAt: Date.now() }));
  s.polls = votes.map(([spaceId, question, day], i) => ({ id: `g-poll-${i}`, spaceId, question, createdAt: Date.now(), options: ['18:00', '20:00'].map((t, k) => ({ id: `g-opt-${i}-${k}`, label: t, start: at(day, t), end: at(day, t) + 7_200_000, votes: [] })) }));
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
}, { plans, todos, votes });

async function today(p, { home, crew, own }) {
  const line = async () => { await p.goto(B + '/app'); await p.waitForSelector('main .today-widget'); return p.locator('.page-head-main').first().innerText(); };
  await give(p, { plans: [[own, 'Dinner', '2026-12-23', '19:00', '21:00']], todos: [[own, 'Bins', '2026-12-23'], [own, 'Call the vet', '2026-12-23']], votes: [[crew, 'Which evening?', '2026-12-28']] });
  ok(/Today at 19:00: Dinner\. 2 tasks for today\.$/.test(await line()), 'Today: the next plan and your to-dos, under the greeting, two facts at most');
  await give(p, { plans: [[home, 'Dinner', '2026-12-23', '19:00', '21:00']], todos: [[home, 'Bins', '2026-12-23']] });
  ok(!/Dinner|task|Nothing planned/.test(await line()) && await p.getByTestId('day-together').getByText('Bins', { exact: true }).count() === 1, `what Today together shows isn’t said above it as well (${(await p.locator('.page-head-main').first().innerText()).replace(/\n/g, ' ')})`);
  await give(p, { plans: [[home, 'Dinner', '2026-12-24', '19:00', '21:00']], votes: [[crew, 'Which evening?', '2026-12-28']] });
  ok(/1 poll is waiting for your vote\.$/.test(await line()), 'a vote people wait for, on a day with nothing else');
  await give(p, { plans: [[home, 'Dinner', '2026-12-24', '19:00', '21:00']] });
  ok(/Nothing planned today\.$/.test(await line()), 'a free day says so');
  ok(await p.locator('.today-widget[data-widget="next"]').getByText('Next evening together').count() === 1 && !/free/i.test(await p.locator('.page-head-main').first().innerText()), 'the time you’re both free is said once, on its card');
}

async function spaces(p, { home, crew }) {
  await give(p, { plans: [[home, 'Dinner', '2026-12-24', '19:00', '21:00'], [crew, 'Ski trip', '2027-01-15', '08:00', '10:00']], votes: [[crew, 'Which evening?', '2026-12-28']] });
  await p.goto(B + '/app/spaces');
  const row = (id) => p.locator(`main a[href*="${id}"]`).first();
  await row(home).waitFor();
  const text = async (id) => (await p.locator('main li').filter({ has: p.locator(`a[href*="${id}"]`) }).first().innerText()).replace(/\s+/g, ' ');
  ok(/Tomorrow, 19:00 · Dinner/.test(await text(home)), `Spaces: the row says what is next (${await text(home)})`);
  ok(/1 poll is waiting for your vote/.test(await text(crew)), 'a vote people wait for goes before a plan that is weeks away');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/glance-spaces.png` });
}

async function calendar(p, { home }) {
  await give(p, { plans: [[home, 'Dinner', '2026-12-24', '19:00', '21:00'], [home, 'Theatre', '2027-01-08', '19:00', '21:00']], todos: [[home, 'Bins', '2026-12-26']] });
  await p.goto(B + '/app/calendar');
  const day = (name) => p.locator('.pager-strip > :first-child').getByRole('button', { name: new RegExp(`^${name}\\b`) });
  await p.waitForSelector('.weekstrip');
  ok(/1 plan/.test(await day('Thursday 24 December').getAttribute('aria-label')) && await day('Thursday 24 December').locator('.weekday-pips i:not(.is-todo)').count() === 1, 'Calendar: a dot on the day of a plan');
  ok(/1 task/.test(await day('Saturday 26 December').getAttribute('aria-label')) && await day('Saturday 26 December').locator('.weekday-pips .is-todo').count() === 1, 'a ring on the day of a to-do');
  const free = await p.locator('.weekday-num.is-together').count();
  ok(free > 0 && free === await p.locator('.weekday[aria-label*="everyone free"]').count(), `and a green date when everyone is free (${free} this week), said in words too`);
  const legend = p.locator('.days-legend');
  ok(await legend.getByText('plan', { exact: true }).count() === 1 && await legend.getByText('task', { exact: true }).count() === 1 && await legend.getByText('everyone free').count() === 1, 'the marks are explained under the days');

  // The whole month, from the week you were on, and back.
  await day('Thursday 24 December').tap();
  const dates = () => p.locator('.days-title');
  ok(await p.locator('.weekday').count() === 7 && await dates().getAttribute('aria-expanded') === 'false', 'one week first');
  await dates().tap();
  await p.waitForFunction(() => !document.querySelector('[data-unfolding]') && document.querySelectorAll('.weekday').length === 31);
  ok(/December 2026/.test(await dates().innerText()) && await day('Thursday 24 December').getAttribute('aria-pressed') === 'true', 'a tap on the dates shows the whole month, on the same day');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/glance-month.png` });
  await p.getByRole('button', { name: 'Next month' }).tap();
  await p.waitForFunction(() => /January 2027/.test(document.querySelector('.days-title').textContent) && !document.querySelector('.pager-beside'));
  await day('Friday 8 January').tap();
  ok(await p.getByText('Theatre').first().isVisible(), 'a day weeks away is two taps from here, with its plans under it');
  await p.reload();
  await p.waitForSelector('.weekstrip.is-month');
  ok(true, 'the calendar opens the way you left it');
  await dates().tap();
  await p.waitForFunction(() => !document.querySelector('[data-unfolding]') && document.querySelectorAll('.weekday').length === 7);
  ok(true, 'the same tap folds it back to one week');
}

async function findTime(p, { home }) {
  // Everyone free on one day; on four more days only you have said so.
  await p.evaluate((home) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const at = (day, time) => new Date(`${day}T${time}:00+01:00`).getTime();
    const free = (memberId, day) => ({ id: `g-${memberId}-${day}`, spaceId: home, memberId, status: 'free', start: at(day, '17:00'), end: at(day, '21:00') });
    const other = s.spaces.find((x) => x.id === home).members.find((m) => m.id !== 'me').id;
    s.activeSpaceId = home; s.events = []; s.tasks = [];
    s.availability = [free('me', '2026-12-24'), free(other, '2026-12-24'), ...['25', '26', '27', '28'].map((d) => free('me', `2026-12-${d}`))];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, home);
  await p.goto(B + '/app/find-time');
  const sure = p.locator('section[aria-labelledby="conf-h"]'), maybe = p.locator('section[aria-labelledby="poss-h"]');
  await maybe.waitFor();
  ok(await sure.getByRole('checkbox').count() === 1 && await maybe.getByRole('checkbox').count() === 2, 'Find time: what is sure in full, two of the times that aren’t');
  await maybe.getByRole('button', { name: 'Show 2 more' }).tap();
  ok(await maybe.getByRole('checkbox').count() === 4 && await maybe.getByRole('button', { name: /^Show \d+ more/ }).count() === 0, 'the rest on one tap');
  ok(await p.getByRole('link', { name: 'Ask with a link' }).getAttribute('href') === '/t', 'the four ways to fill the days end with a link for someone without the app');
}

async function costs(p, { home, crew }) {
  const settle = p.locator('[id^="settle-"]');
  await p.goto(`${B}/app/space?id=${crew}&tab=money`);
  await settle.waitFor();
  const people = settle.getByRole('button', { name: 'Balances' });
  ok(await people.getAttribute('aria-expanded') === 'false' && await settle.getByRole('button', { name: 'Mark paid' }).count() > 0, 'Costs of a group: who pays whom in a line each, everyone’s balance folded');
  await people.tap();
  await p.waitForFunction(() => [...document.querySelectorAll('[id^="settle-"] button')].some((b) => b.getAttribute('aria-expanded') === 'true'));
  ok(await settle.getByText('Noor', { exact: true }).last().isVisible(), 'one tap shows them');
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  const top = p.getByTestId('costs-summary');
  await top.getByRole('button', { name: 'Mark paid' }).tap();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Record payment' }).tap();
  await top.getByText('All settled up').waitFor();
  ok(await p.getByRole('button', { name: 'Mark paid' }).count() === 0, 'two people: paid from the top card, which then says all settled up');
}

/** On a computer the menu is a side bar: always there, however far down the page you are. */
async function computer(b) {
  const ctx = await quiet(b, { viewport: { width: 1280, height: 640 }, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  const menu = p.getByRole('navigation', { name: 'Main' });
  const top = async () => Math.round((await menu.boundingBox()).y);
  await p.evaluate(() => scrollTo({ top: 400, behavior: 'instant' }));
  await p.waitForFunction(() => scrollY > 300);
  ok(await top() === 0, `a computer, 400 px down the page: the side bar is still there (its top at ${await top()})`);
  await menu.getByRole('button', { name: 'Add' }).click();
  await p.locator('dialog[open]').waitFor();
  ok(await top() === 0 && await p.evaluate(() => scrollY > 300), 'and behind an open sheet, with the page where it was');
  await ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  await computer(b);
  const { ctx, p, errors, ids } = await open(b);
  await today(p, ids);
  await spaces(p, ids);
  await calendar(p, ids);
  await findTime(p, ids);
  await costs(p, ids);
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await ctx.close();

  // The smallest phone, every language: nothing sticks out sideways, and a cut word is found.
  const fits = await Promise.all(LANGS.map(async (lang) => {
    const { ctx, p, errors, ids } = await open(b, lang, 320);
    const wide = [];
    const look = async (name) => {
      await p.waitForSelector('main h1');
      await p.waitForTimeout(400);
      const m = await p.evaluate(() => ({ page: document.documentElement.scrollWidth, cut: [...document.querySelectorAll('main button, main a.astryx-button, main [role="radio"]')].filter((e) => e.getClientRects().length).flatMap((e) => [...e.querySelectorAll('*')].filter((x) => !x.children.length && x.textContent.trim() && getComputedStyle(x).position !== 'absolute' && x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 1).map((x) => x.textContent.trim())) }));
      if (m.page > 320 || m.cut.length) wide.push(`${name}: ${m.page} px ${m.cut.join(', ')}`);
    };
    for (const [name, url] of [['Today', '/app'], ['Spaces', '/app/spaces'], ['Calendar', '/app/calendar'], ['Find time', '/app/find-time'], ['Costs of two', `/app/space?id=${ids.home}&tab=money`], ['Costs of a group', `/app/space?id=${ids.crew}&tab=money`], ['Language', '/app/settings?show=language']]) { await p.goto(B + url); await look(name); }
    await p.goto(B + '/app/calendar');
    await p.locator('.days-title').tap();
    await p.waitForSelector('.weekstrip.is-month');
    await look('Month');
    await ctx.close();
    return [lang, [...wide, ...errors]];
  }));
  const bad = fits.filter(([, wrong]) => wrong.length).map(([lang, wrong]) => `${lang}: ${wrong.join(' | ')}`);
  ok(!bad.length, `320 px, ${LANGS.join(', ')}: eight screens each, nothing sticks out or is cut ${bad.join(' || ')}`);
  await b.close();
  console.log('glance: ok');
})().catch((e) => { console.error(e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
