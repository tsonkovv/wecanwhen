// Low-battery day (WCW-260), beta build only (NEXT_PUBLIC_LOW_BATTERY=beta with NEXT_PUBLIC_DROP_IT_IN=beta): one tap on
// Today proposes a lighter day; nothing changes before "Make it lighter"; tasks and my own hours change then, a plan with
// somebody in it is only asked about; one Undo takes all of it back, also after a reload and after the other's yes. Then the
// other side: the question says why, in a warm voice, and one tap answers it. What can't wait isn't suggested, a day that
// is light already says so, and the card fits 320 px in Czech, Polish, Ukrainian and Bulgarian, two of them also at 390.
// With LOW_OFF=1 it checks a normal build instead: nothing of it is there.
//   BASE_URL=http://localhost:3000 node e2e/low-battery.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const NOW = '2027-03-10T15:00:00+01:00'; // a Wednesday
const at = (day, time) => +new Date(`2027-03-${day}T${time}:00+01:00`);

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
/** Everything the lighter day could touch, as it stands. */
const all = (s) => JSON.stringify([s.tasks, s.events, s.availability, s.asks].map((l) => [...(l ?? [])].map((x) => JSON.stringify(x, Object.keys(x).sort())).sort()));
/** The same without the marks of who touched it last, which an Undo sets anew. */
const facts = (s) => JSON.stringify([
  s.tasks.map((t) => [t.id, t.title, t.due, t.assignee, t.done]), s.events.map((e) => [e.id, e.title, e.start, e.end, e.rsvp]),
  s.availability.map((a) => [a.id, a.memberId, a.start, a.end, a.status]), (s.asks ?? []).map((a) => [a.id, a.kind, a.items]),
].map((l) => l.map((x) => JSON.stringify(x)).sort()));
const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${SHOTS}/low-${name}.png` });
};
/** What it says, without the marks that keep a time on one line. */
const says = async (el) => (await el.innerText()).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
const until = async (fn, what) => { for (const t = Date.now(); Date.now() - t < 6000; await new Promise((r) => setTimeout(r, 50))) if (await fn()) return ok(true, what); throw new Error('FAIL (timeout): ' + what); };
const pill = (p) => p.getByTestId('low-battery'), card = (p) => p.getByTestId('low-card');

async function open(b, opts, lang) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage(), errors = [], sent = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));
  await p.clock.setFixedTime(new Date(NOW));
  await p.goto(`${B}/app`);
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  if (lang) await p.evaluate((l) => { const x = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...x, language: l })); }, lang);
  return { ctx, p, errors, sent };
}

/** A full Wednesday before a night shift: three tasks that can wait and one that can't, and dinner at seven with Jamie. */
const TITLES = ['Vacuum the living room', 'Return the parcel', 'Water the plants', 'Pay the rent', 'Dinner at ours'];
async function seed(p, { light = false } = {}) {
  await p.evaluate(([titles, isLight, t]) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id, now = Date.now();
    s.tasks = s.tasks.filter((x) => !x.due || x.due > '2027-03-10');
    s.events = s.events.filter((e) => e.start > t.night || e.end < now);
    s.availability = s.availability.filter((a) => !(a.memberId === 'me' && a.end > now && a.start < t.friday));
    s.asks = [];
    if (!isLight) {
      const task = (i, over = {}) => s.tasks.push({ id: `l${i}`, spaceId: home, title: titles[i], due: '2027-03-10', assignee: 'me', done: false, createdAt: now - 1000, ...over });
      task(0); task(1, { due: '2027-03-08' }); task(2, { assignee: undefined }); task(3);
      s.events.push({ id: 'l-e', spaceId: home, title: titles[4], start: t.seven, end: t.ten, allDay: false, rsvp: { me: 'going', 'demo-jamie': 'going' } });
      s.availability.push({ id: 'l-n', spaceId: home, memberId: 'me', start: t.shift, end: t.home, status: 'busy' });
      for (const m of ['me', 'demo-jamie']) s.availability.push({ id: `f-${m}`, spaceId: home, memberId: m, start: t.free, end: t.freeEnd, status: 'free' });
    }
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, [TITLES, light, { seven: at(10, '19:00'), ten: at(10, '22:00'), shift: at(10, '22:30'), home: at(11, '06:30'), night: at(11, '05:00'), friday: at(12, '12:00'), free: at(12, '17:00'), freeEnd: at(12, '23:00') }]);
  await p.reload();
  await p.waitForSelector('main .today-widget');
}
const due = (s) => Object.fromEntries(s.tasks.filter((t) => /^l\d$/.test(t.id)).map((t) => [t.id, t.due]));
const dinner = (s) => s.events.find((e) => e.id === 'l-e');

async function off(b) {
  const { p, errors } = await open(b, devices['iPhone 13']);
  await seed(p);
  ok(!(await pill(p).count()) && !(await card(p).count()) && !(await p.getByText(/low battery/i).count()), 'a normal build says nothing of a low battery');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
}

async function mine(b) {
  const { ctx, p, errors, sent } = await open(b, devices['iPhone 13']);
  await seed(p);
  const before = await store(p), row = (name) => card(p).getByRole('checkbox', { name }), press = (name) => card(p).getByRole('button', { name, exact: true }).click();
  await shot(p, 'pill');
  await pill(p).click();
  await card(p).getByText('A lighter day').waitFor();
  ok(true, 'one tap on Today: a lighter day is proposed');
  const text = await says(card(p));
  ok(/Nothing changes until you say yes/.test(text), 'and it says that nothing changes until I say yes');
  ok(/3 tasks can wait/.test(text) && !/Pay the rent/.test(text), 'three tasks can wait; the rent isn’t among them');
  ok(/30 minutes of it: 19:00–19:30/.test(text) && /changes only when Jamie says yes/.test(text), 'tonight’s plan: 30 minutes of it, and only with Jamie’s yes');
  ok(/Thu 11 Mar 6:30–13:30, after your night shift/.test(text), 'the sleep after the night shift is kept free');
  ok(/“Alex has a low battery today and still wants this time together.”/.test(text), 'what Jamie would read is there word for word');
  ok(!/sorry|fail|missed|should have|lazy|behind/i.test(text), 'and nothing in it blames anybody');
  await shot(p, 'offer');
  ok(all(await store(p)) === all(before), 'nothing has changed yet');
  await press('Not now');
  await pill(p).waitFor();
  ok(all(await store(p)) === all(before), 'Not now: still nothing');
  await until(() => pill(p).evaluate((el) => el === document.activeElement || el.contains(document.activeElement)), 'and the keyboard is back where it was');

  // Yes to all of it, a reload in between, and one Undo.
  await pill(p).click();
  await card(p).getByRole('button', { name: 'Make it lighter' }).click();
  await card(p).getByText('Low-battery day').waitFor();
  let s = await store(p);
  ok(JSON.stringify(due(s)) === JSON.stringify({ l0: '2027-03-12', l1: '2027-03-12', l2: '2027-03-12', l3: '2027-03-10' }), 'yes: the three tasks are on Friday, the rent is still today');
  ok(dinner(s).start === at(10, '19:00') && dinner(s).end === at(10, '22:00'), 'dinner stands as it was');
  const q = s.asks.at(-1);
  ok(s.asks.length === 1 && q.items[0] === 'l-e' && q.start === at(10, '19:00') && q.end === at(10, '19:30') && q.why === 'low_battery', 'Jamie is asked about 30 minutes of it, with the reason');
  ok(s.availability.some((a) => a.memberId === 'me' && a.status === 'busy' && a.start === at(11, '06:30') && a.end === at(11, '13:30')), 'my sleep is marked busy');
  ok(/3 tasks moved[\s\S]*Dinner at ours[\s\S]*Waiting for Jamie[\s\S]*Your sleep is kept free/.test(await says(card(p))), 'the card says what became of it');
  ok(/Moved isn’t missed, and your streaks stay/.test(await says(card(p))), 'and that moved isn’t missed');
  await shot(p, 'done');
  await p.reload();
  await card(p).getByText('Low-battery day').waitFor();
  ok(true, 'it is still there after a reload');
  await press('Undo');
  await pill(p).waitFor();
  ok(facts(await store(p)) === facts(before), 'one tap on Undo: every task, plan, hour and question is as it was');

  // Only some of it, my way.
  await pill(p).click();
  await card(p).getByRole('button', { name: 'Choose the tasks and the day' }).click();
  await card(p).getByRole('checkbox', { name: 'Water the plants' }).click();
  await card(p).getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Sat 13' }).click();
  await until(async () => /2 tasks can wait[\s\S]*Sat 13 Mar: Return the parcel, Vacuum the living room/.test(await says(card(p))), 'another day and one task less: two taps');
  await card(p).getByRole('button', { name: 'Choose for Dinner at ours' }).click();
  await card(p).getByRole('radio', { name: 'Another day' }).click();
  await until(async () => /Another day: Fri 12 Mar 19:00–22:00/.test(await says(card(p))), 'or dinner another day: the next evening that suits both');
  await shot(p, 'choose');
  await row('Keep my sleep free').click();
  await row('Tell Jamie why').click();
  await card(p).getByRole('button', { name: 'Make it lighter' }).click();
  await card(p).getByText('Low-battery day').waitFor();
  s = await store(p);
  ok(due(s).l0 === '2027-03-13' && due(s).l1 === '2027-03-13' && due(s).l2 === '2027-03-10', 'only the two tasks moved, to Saturday');
  ok(s.asks.at(-1).start === at(12, '19:00') && !s.asks.at(-1).why, 'Jamie is asked about Friday, without the reason');
  ok(s.availability.length === before.availability.length, 'and my hours stayed as they were');

  // Jamie's yes comes in; Undo still takes it back, and asks Jamie about the old time.
  await p.evaluate(([a, z]) => {
    const x = JSON.parse(localStorage.getItem('wcw-data-v1')), e = x.events.find((y) => y.id === 'l-e'), k = x.asks.at(-1);
    e.start = a; e.end = z; k.answers = { ...k.answers, 'demo-jamie': 'yes' };
    localStorage.setItem('wcw-data-v1', JSON.stringify(x));
  }, [at(12, '19:00'), at(12, '22:00')]);
  await p.reload();
  await until(async () => /Fri 12 Mar · 19:00–22:00 · Jamie: yes/.test((await says(card(p))).replace(/\n/g, '')), 'Jamie’s yes shows on the card');
  await press('Undo');
  await pill(p).waitFor();
  s = await store(p);
  ok(dinner(s).start === at(10, '19:00') && dinner(s).end === at(10, '22:00') && due(s).l0 === '2027-03-10' && due(s).l1 === '2027-03-08', 'Undo after the yes: dinner is back at seven today, and so are the tasks');
  ok(s.asks.length === 1 && !s.asks[0].start && s.asks[0].items[0] === 'l-e', 'and Jamie is asked again, as the yes was to the other day');

  // Nothing ticked is a fine answer too.
  await pill(p).click();
  for (const name of [/tasks can wait/, 'Dinner at ours', 'Keep my sleep free']) await row(name).click();
  await card(p).getByRole('button', { name: 'Take it easy' }).click();
  await card(p).getByText('Rest well. Your streaks stay.').waitFor();
  ok(due(await store(p)).l0 === '2027-03-10', 'nothing ticked: nothing moves, and the day counts as low battery all the same');
  await press('Undo');

  const leaked = sent.filter((x) => TITLES.some((t) => decodeURIComponent(x.replace(/%(?![0-9a-f]{2})/gi, '')).toLowerCase().includes(t.toLowerCase())) || /low.?battery/i.test(x.split(' ').slice(1).join(' ').replace(/low_battery_(proposed|accepted)/g, '')));
  ok(!leaked.length, `no request carried a title or a reason (${sent.length} looked at)`);
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** The other side: Jamie is the one with the low battery. */
async function theirs(b) {
  const { ctx, p, errors } = await open(b, devices['iPhone 13']);
  await seed(p);
  const askMe = async () => {
    await p.evaluate(([start, end]) => {
      const s = JSON.parse(localStorage.getItem('wcw-data-v1')), e = s.events.find((x) => x.id === 'l-e');
      e.end = start + 3 * 3_600_000;
      s.asks = [{ id: 'q', spaceId: e.spaceId, kind: 'event', items: ['l-e'], by: 'demo-jamie', at: Date.now() - 60_000, start, end, why: 'low_battery' }];
      localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    }, [at(10, '19:00'), at(10, '19:30')]);
    await p.reload();
    await p.getByTestId('asked-card').waitFor();
  };
  await askMe();
  const q = p.getByTestId('asked-card'), text = await says(q);
  ok(/Jamie has a low battery today and still wants this time together\./.test(text), 'the question says why, in a warm voice');
  ok(/19:00–19:30/.test(text) && /Instead of Wed 10 Mar · 19:00–22:00/.test(text) && /Does the short version work for you\?/.test(text), 'and what would change');
  ok(dinner(await store(p)).end === at(10, '22:00'), 'nothing has changed before my answer');
  await shot(p, 'asked');
  const t = Date.now();
  await q.getByRole('button', { name: 'Yes', exact: true }).click();
  await q.waitFor({ state: 'hidden' });
  ok(dinner(await store(p)).end === at(10, '19:30'), `one tap: it is the short version for both (${Date.now() - t} ms)`);
  await p.getByRole('button', { name: 'Undo' }).click();
  await until(async () => dinner(await store(p)).end === at(10, '22:00'), 'Undo: as it was');
  await q.waitFor();
  await askMe();
  await q.getByRole('button', { name: 'No', exact: true }).click();
  await q.waitFor({ state: 'hidden' });
  ok(dinner(await store(p)).end === at(10, '22:00'), 'No: dinner stays as planned');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Nothing on, and less motion wanted. */
async function light(b) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], reducedMotion: 'reduce' });
  await seed(p, { light: true });
  await pill(p).click();
  await card(p).getByText('Your day is light already').waitFor();
  ok(!(await card(p).getByRole('checkbox').count()), 'a day that is light already says so, with nothing to tick');
  ok(!/transform/.test(await card(p).locator('.low-fill').evaluate((el) => getComputedStyle(el).transitionProperty)), 'with less motion the battery only changes colour');
  await shot(p, 'light-day');
  await card(p).getByRole('button', { name: 'Take it easy' }).click();
  await card(p).getByRole('button', { name: 'Tell someone' }).waitFor();
  ok(/Rest well\. Your streaks stay\./.test(await says(card(p))), 'and it wishes a good rest; somebody can be told in the chat');
  await p.clock.setFixedTime(new Date('2027-03-11T04:59:00+01:00'));
  await p.reload();
  await card(p).waitFor();
  ok(true, 'the night still belongs to it');
  await p.clock.setFixedTime(new Date('2027-03-11T09:00:00+01:00'));
  await p.reload();
  await pill(p).waitFor();
  ok(!(await card(p).count()), 'the next morning is a new day');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Whole words in every state of the card, and nothing wider than a small phone. */
async function fits(b, lang, width = 320) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width, height: width === 320 ? 640 : 844 } }, lang);
  await seed(p);
  const check = async (what) => {
    await p.waitForTimeout(500);
    await shot(p, `${lang}-${width}-${what.replace(/ /g, '-')}`);
    const c = await p.evaluate(() => [...document.querySelectorAll('[data-testid="low-card"] button, [data-testid="low-card"] label, [data-testid="low-card"] .astryx-text, [data-testid="low-battery"]')].filter((el) => el.offsetParent && !el.closest('.chip-strip') && [el, ...el.querySelectorAll('*')].some((x) => x.clientWidth > 1 && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible')).map((el) => el.innerText.slice(0, 40)));
    ok(!c.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang}: ${what} fits ${width} px ${c.join(' | ')}`);
  };
  await check('the button');
  await pill(p).click();
  await check('the lighter day');
  ok(!/low battery|lighter|can wait|minutes of it/i.test(await says(card(p))), `${lang}: nothing in English`);
  await card(p).locator('.low-more').nth(0).click();
  await check('the tasks to choose');
  await card(p).locator('.low-more').nth(1).click();
  await check('the plan to choose');
  await card(p).locator('.astryx-button').filter({ hasNot: p.locator('svg') }).nth(-2).click();
  await p.locator('[data-testid="low-card"][data-phase="done"]').waitFor();
  await check('what became of it');
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  if (process.env.LOW_OFF) await off(b);
  else if (process.env.LOW_ONLY === 'mine') await mine(b);
  else if (process.env.LOW_ONLY === 'fits') await Promise.all([fits(b, 'cs'), fits(b, 'pl')]);
  else {
    await Promise.all([mine(b), theirs(b), light(b)]);
    await Promise.all([fits(b, 'cs'), fits(b, 'pl'), fits(b, 'uk')]);
    await Promise.all([fits(b, 'bg'), fits(b, 'pl', 390), fits(b, 'uk', 390)]);
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
