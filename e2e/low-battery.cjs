// Low-battery day (WCW-260), beta build only (NEXT_PUBLIC_LOW_BATTERY=beta with NEXT_PUBLIC_DROP_IT_IN=beta): one tap on
// Today proposes a lighter day; nothing changes before "Make it lighter"; tasks and my own hours change then, a plan with
// somebody in it is only asked about; one Undo takes all of it back, also after a reload and after the other's yes. Then the
// other side: the question says why, in a warm voice, and one tap answers it. What can't wait isn't suggested, a day that
// is light already says so, two quick taps are one (quick keys are not), and the card fits 320 px, a link as a title too, in Czech, Polish,
// Ukrainian and Bulgarian, two of them also at 390.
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
/** Yes, and the moment after it in which a second tap does nothing. */
const lighter = async (p) => { await card(p).getByRole('button', { name: 'Make it lighter' }).click(); await card(p).getByText('You’re taking it easy today').waitFor(); await p.waitForTimeout(700); };
/** The button is back, and the moment has passed in which a second tap does nothing. */
const back = async (p) => { await pill(p).waitFor(); await p.waitForTimeout(700); };
const inView = (el) => el.evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 60; });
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
/** A link that leaves the line above it empty: its words begin lower than its own box. */
const blank = (p) => p.evaluate(() => [...document.querySelectorAll('[data-testid="low-card"] .meta-part')].filter((el) => el.offsetParent).flatMap((el) => {
  const range = document.createRange(); range.selectNodeContents(el.lastChild);
  const first = [...range.getClientRects()].find((r) => r.width > 1);
  return first && first.top - el.getBoundingClientRect().top > first.height / 2 ? [`empty line: ${el.innerText.slice(0, 40)}`] : [];
}));
/** What is wider than its room, cut away or pushed to a line below. */
const tight = async (p) => [
  ...await p.evaluate(() => [...document.querySelectorAll('[data-testid="low-card"] button, [data-testid="low-card"] label, [data-testid="low-card"] .astryx-text, [data-testid="low-battery"]')].filter((el) => el.offsetParent && !el.closest('.chip-strip') && [el, ...el.querySelectorAll('*')].some((x) => x.clientWidth > 1 && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible')).map((el) => el.innerText.slice(0, 40))),
  ...await cut(p), ...await blank(p), ...(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth) ? ['the page'] : []),
];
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
  ok(!(await pill(p).count()) && !(await card(p).count()) && !(await p.getByText(/tak(e|ing) it easy|low battery/i).count()), 'a normal build says nothing of it');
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
  ok(/“Alex is taking it easy today and still wants this time together.”/.test(text), 'what Jamie would read is there word for word');
  ok(!/sorry|fail|missed|should have|lazy|behind/i.test(text), 'and nothing in it blames anybody');
  await shot(p, 'offer');
  ok(all(await store(p)) === all(before), 'nothing has changed yet');
  await press('Not now');
  await back(p);
  ok(all(await store(p)) === all(before), 'Not now: still nothing');
  await until(() => pill(p).evaluate((el) => el === document.activeElement || el.contains(document.activeElement)), 'and the keyboard is back where it was');

  // Yes to all of it, a reload in between, and one Undo.
  await pill(p).click();
  await lighter(p);
  let s = await store(p);
  ok(JSON.stringify(due(s)) === JSON.stringify({ l0: '2027-03-12', l1: '2027-03-12', l2: '2027-03-12', l3: '2027-03-10' }), 'yes: the three tasks are on Friday, the rent is still today');
  ok(dinner(s).start === at(10, '19:00') && dinner(s).end === at(10, '22:00'), 'dinner stands as it was');
  const q = s.asks.at(-1);
  ok(s.asks.length === 1 && q.items[0] === 'l-e' && q.start === at(10, '19:00') && q.end === at(10, '19:30') && q.why === 'low_battery', 'Jamie is asked about 30 minutes of it, with the reason');
  ok(s.availability.some((a) => a.memberId === 'me' && a.status === 'busy' && a.start === at(11, '06:30') && a.end === at(11, '13:30')), 'my sleep is marked busy');
  ok(/3 tasks moved[\s\S]*Fri 12 Mar[\s\S]*Vacuum the living room[\s\S]*Dinner at ours[\s\S]*Waiting for Jamie[\s\S]*Your sleep is kept free/.test(await says(card(p))), 'the card says what became of it');
  ok(/Moved isn’t missed, and your streaks stay/.test(await says(card(p))), 'and that moved isn’t missed');
  await shot(p, 'done');
  await p.reload();
  await card(p).getByText('You’re taking it easy today').waitFor();
  ok(true, 'it is still there after a reload');
  await press('Undo');
  await back(p);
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
  await lighter(p);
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
  await back(p);
  s = await store(p);
  ok(dinner(s).start === at(10, '19:00') && dinner(s).end === at(10, '22:00') && due(s).l0 === '2027-03-10' && due(s).l1 === '2027-03-08', 'Undo after the yes: dinner is back at seven today, and so are the tasks');
  ok(s.asks.length === 1 && !s.asks[0].start && s.asks[0].items[0] === 'l-e', 'and Jamie is asked again, as the yes was to the other day');

  // Nothing ticked is a fine answer too.
  await pill(p).click();
  for (const name of [/tasks can wait/, 'Dinner at ours', 'Keep my sleep free']) await row(name).click();
  await card(p).getByRole('button', { name: 'Take it easy today' }).click();
  await card(p).getByText('Rest well. Your streaks stay.').waitFor();
  await p.waitForTimeout(700);
  ok(due(await store(p)).l0 === '2027-03-10', 'nothing ticked: nothing moves, and the day counts as low battery all the same');
  await press('Undo');

  const leaked = sent.filter((x) => TITLES.some((t) => decodeURIComponent(x.replace(/%(?![0-9a-f]{2})/gi, '')).toLowerCase().includes(t.toLowerCase())) || /low.?battery/i.test(x.split(' ').slice(1).join(' ').replace(/low_battery_(proposed|accepted)/g, '')));
  ok(!leaked.length, `no request carried a title or a reason (${sent.length} looked at)`);
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** The other side: Jamie is the one taking it easy. */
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
  ok(/Jamie suggests a shorter version/.test(text), 'Jamie suggests a shorter version, not another time');
  ok(/Jamie is taking it easy today and still wants this time together\./.test(text), 'the question says why, in a warm voice');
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

/** A long list on a small phone: every tap hits what it was meant for, and the answer is where I look. */
async function many(b) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width: 390, height: 664 } });
  await seed(p);
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), t = s.tasks.find((x) => x.id === 'l0');
    for (let i = 4; i < 9; i++) s.tasks.push({ ...t, id: `l${i}`, title: `Sort shelf ${i}` });
    s.tasks.push({ ...t, id: 'l9', title: 'Take antibiotics' });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await pill(p).click();
  await card(p).getByRole('checkbox', { name: '8 tasks can wait' }).waitFor();
  ok(!/antibiotics/.test(await says(card(p))) && /Sort shelf 8/.test(await says(card(p))), 'every task that would go is named; the medicine stays');
  const more = card(p).getByRole('button', { name: 'Choose for Dinner at ours' });
  await card(p).getByRole('button', { name: 'Choose the tasks and the day' }).click();
  await card(p).getByRole('button', { name: /^Show \d+ more$/ }).focus();
  await p.keyboard.press('Enter');
  await until(() => p.evaluate(() => document.activeElement?.type === 'checkbox' && [...document.querySelectorAll('.low-choose input[type=checkbox]')].indexOf(document.activeElement) === 5), '"Show more": the keyboard goes on with the first task it brought');
  await more.scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  const y = (await more.boundingBox()).y;
  await more.click();
  await card(p).getByRole('radio', { name: 'Another day' }).waitFor();
  await p.waitForTimeout(500);
  ok(Math.abs((await more.boundingBox()).y - y) < 2, 'a second row opens where I tapped, and the list above stays open');
  await card(p).getByRole('radio', { name: 'Another day' }).click();
  await card(p).getByRole('button', { name: 'Make it lighter' }).dblclick({ delay: 40 });
  await card(p).getByText('You’re taking it easy today').waitFor();
  await p.waitForTimeout(1200);
  ok(await card(p).getAttribute('data-phase') === 'done' && new URL(p.url()).pathname === '/app', 'a double tap on yes is one yes: no Undo, no link');
  ok(await inView(card(p).getByText('You’re taking it easy today')), 'what became of it is in view');
  await shot(p, 'many-done');

  // They said yes to Friday, and it is late: what can't be asked any more isn't undone.
  const answer = (to, by) => p.evaluate(([w, a]) => {
    const x = JSON.parse(localStorage.getItem('wcw-data-v1')), e = x.events.find((y) => y.id === 'l-e'), k = x.asks.find((y) => y.start);
    if (a === 'yes') { e.start = k.start; e.end = k.end; }
    k.answers = { 'demo-jamie': a };
    if (w) x.asks.push({ id: 'counter', spaceId: e.spaceId, kind: 'event', items: ['l-e'], by: 'demo-jamie', at: Date.now(), start: w[0], end: w[1] });
    localStorage.setItem('wcw-data-v1', JSON.stringify(x));
  }, [to, by]);
  await answer([at(13, '18:00'), at(13, '21:00')], 'change');
  await p.reload();
  await until(async () => /Jamie: change · Wed 10 Mar · 19:00–22:00/.test((await says(card(p))).replace(/\n/g, '')), 'Jamie would rather another time: dinner still stands where it was');
  ok(/Jamie suggests another time[\s\S]*Sat 13 Mar · 18:00–21:00/.test(await says(p.getByTestId('asked-card'))), 'and that time is mine to say yes to');
  await answer(undefined, 'yes');
  await p.clock.setFixedTime(new Date('2027-03-10T22:30:00+01:00'));
  await p.reload();
  await card(p).getByRole('button', { name: 'Undo' }).click();
  await pill(p).waitFor();
  await until(async () => /This stays: Dinner at ours, Fri 12 Mar 19:00–22:00/.test(await says(p.locator('body'))), 'Undo at half past ten says that dinner stays on Friday');
  const s = await store(p);
  ok(dinner(s).start === at(12, '19:00') && due(s).l0 === '2027-03-10', 'and the tasks are back');
  await p.waitForTimeout(700);
  ok(await inView(pill(p)), 'the button is in view again');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Two quick taps on the way out, and an evening that goes past midnight. */
async function night(b) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 } });
  await seed(p, { light: true });
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie')).id;
    for (const [i, title] of ['Vacuum the living room', 'Return the parcel'].entries()) s.tasks.push({ id: `l${i}`, spaceId: home, title, due: '2027-03-10', assignee: 'me', done: false, createdAt: Date.now() - 1000 });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await p.waitForSelector('main .today-widget');
  const before = await store(p);
  const twice = async (name) => {
    const el = card(p).getByRole('button', { name, exact: true });
    await el.scrollIntoViewIfNeeded();
    await p.waitForTimeout(500);
    const q = await el.boundingBox(), x = q.x + q.width / 2, y = q.y + q.height / 2;
    await p.touchscreen.tap(x, y);
    await p.waitForTimeout(120); // a quick second tap; a busy machine makes it slower by itself
    await p.touchscreen.tap(x, y);
    await back(p);
    ok(facts(await store(p)) === facts(before) && new URL(p.url()).pathname === '/app' && !(await p.locator('[role=dialog]:visible, dialog[open]').count()), `a double tap on "${name}" is one: what lies below it isn’t hit`);
  };
  await pill(p).click();
  await twice('Not now');
  await pill(p).click();
  await lighter(p);
  ok(/2 tasks moved[\s\S]*Tomorrow/.test(await says(card(p))), 'both tasks are on tomorrow');
  await p.clock.setFixedTime(new Date('2027-03-11T00:30:00+01:00'));
  await p.reload();
  await until(async () => /2 tasks moved[\s\S]*Today/.test(await says(card(p))) && !/Tomorrow/.test(await says(card(p))), 'half past midnight: that day is called today');
  await twice('Undo');
  ok(!errors.length, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

/** Quick fingers on a long list, quick keys, and a long name on a small phone. */
async function quick(b) {
  const { ctx, p, errors } = await open(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 } });
  await seed(p, { light: true });
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie'));
    s.spaces = s.spaces.filter((x) => x === home || x.kind === 'personal');
    home.members = home.members.filter((m) => ['me', 'demo-jamie'].includes(m.id));
    home.members.find((m) => m.id === 'demo-jamie').name = 'Oleksandra Kovalenko';
    const add = (id, title, due) => s.tasks.push({ id, spaceId: home.id, title, due, assignee: 'me', done: false, createdAt: Date.now() - 1000 });
    for (let i = 0; i < 9; i++) add(`l${i}`, i ? `Sort shelf ${i}` : 'https://example.com/l0/4f8a2c77d1e94b5e9c0d1b6a3f5e7788', '2027-03-10');
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await p.waitForSelector('main .today-widget');
  await pill(p).click();
  await card(p).locator('.low-more').first().click();
  await p.waitForTimeout(600);
  const more = card(p).getByRole('button', { name: 'Show 4 more' }), ticks = async () => (await card(p).getByRole('checkbox').evaluateAll((l) => l.filter((x) => x.checked).length));
  await more.scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  const was = await ticks(), q = await more.boundingBox(), at = [q.x + q.width / 2, q.y + q.height / 2];
  await p.touchscreen.tap(...at);
  await p.waitForTimeout(120); // a quick second tap; a busy machine makes it slower by itself
  await p.touchscreen.tap(...at);
  await until(async () => (await ticks()) === was + 4, 'a double tap on "Show 4 more" shows four more, and unticks none of them');

  const press = async (name) => { await card(p).getByRole('button', { name, exact: true }).focus(); await p.keyboard.press('Enter'); };
  await press('Not now');
  await pill(p).waitFor();
  await p.keyboard.press('Enter');
  await card(p).getByRole('button', { name: 'Make it lighter' }).waitFor();
  ok(true, 'the keyboard is as fast as you like: Not now, and open again at once');
  await p.waitForTimeout(700);
  await press('Make it lighter');
  await card(p).getByText('You’re taking it easy today').waitFor();
  await press('Undo');
  await pill(p).waitFor();
  ok(!(await store(p)).tasks.some((t) => /^l\d$/.test(t.id) && t.due !== '2027-03-10'), 'and Undo right after the yes');
  await back(p);

  await pill(p).click();
  await lighter(p);
  await card(p).getByRole('button', { name: 'Tell Oleksandra Kovalenko' }).waitFor();
  const c = await tight(p);
  await shot(p, 'long-name');
  ok(!c.length, `a long name on a button and a link in the list fit 320 px ${c.join(' | ')}`);

  // Two windows: the offer stands open in the second one when the day is made lighter in the first.
  await press('Undo');
  await pill(p).waitFor();
  const q2 = await ctx.newPage();
  await q2.clock.install({ time: new Date(await p.evaluate(() => Date.now())) });
  await q2.goto(`${B}/app`);
  await pill(q2).click();
  await card(q2).getByRole('button', { name: 'Make it lighter' }).waitFor();
  await pill(p).click();
  await lighter(p);
  await card(q2).getByText('You’re taking it easy today').waitFor();
  await q2.waitForTimeout(700);
  await card(q2).getByRole('button', { name: 'Undo', exact: true }).click();
  await until(async () => await pill(q2).count() === 1 && !(await card(q2).count()), 'Undo in the second window: the button is back there, not the offer it had open before');
  await pill(p).waitFor();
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
  await card(p).getByRole('button', { name: 'Take it easy today' }).click();
  await card(p).getByRole('button', { name: 'Tell someone' }).waitFor();
  await p.waitForTimeout(700);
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
  await p.evaluate(() => { // a link as a title: nothing in it to break at
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    for (const x of [...s.tasks, ...s.events]) if (['l1', 'l-e'].includes(x.id)) x.title = `https://example.com/${x.id}/4f8a2c77d1e94b5e9c0d1b6a3f5e7788`;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await p.waitForSelector('main .today-widget');
  const check = async (what) => {
    await p.waitForTimeout(500);
    await shot(p, `${lang}-${width}-${what.replace(/ /g, '-')}`);
    const c = await tight(p);
    ok(!c.length, `${lang}: ${what} fits ${width} px ${c.join(' | ')}`);
  };
  await check('the button');
  await pill(p).click();
  await check('the lighter day');
  ok(!/easy today|low battery|lighter|can wait|minutes of it/i.test(await says(card(p))), `${lang}: nothing in English`);
  await card(p).locator('.low-more').nth(0).click();
  await check('the tasks to choose');
  await card(p).locator('.low-more').nth(1).click();
  await check('the plan to choose');
  await card(p).locator('.astryx-button').filter({ hasNot: p.locator('svg') }).nth(-2).click();
  await p.locator('[data-testid="low-card"][data-phase="done"]').waitFor();
  await check('what became of it');
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    s.asks.find((a) => a.start).answers = { 'demo-jamie': 'no' };
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await card(p).waitFor();
  await check('a no');
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch(WIDEST);
  if (process.env.LOW_OFF) await off(b);
  else if (process.env.LOW_ONLY === 'mine') await Promise.all([mine(b), theirs(b), many(b), light(b), night(b), quick(b)]);
  else if (process.env.LOW_ONLY === 'fits') for (const w of [320, 360]) { await Promise.all([fits(b, 'cs', w), fits(b, 'pl', w)]); await Promise.all([fits(b, 'uk', w), fits(b, 'bg', w)]); }
  else {
    await Promise.all([mine(b), theirs(b)]);
    await Promise.all([many(b), light(b), night(b), quick(b)]);
    await Promise.all([fits(b, 'cs'), fits(b, 'pl'), fits(b, 'uk')]);
    await Promise.all([fits(b, 'bg'), fits(b, 'pl', 390), fits(b, 'uk', 390)]);
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
