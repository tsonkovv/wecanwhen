// Splitting a bill, findable (WCW-244). Plamen, on the live app: "Anywhere i didnt find how to share split bill
// option or split bill option at all as well". The question is always there, right under the amount, also for
// somebody who is alone in a space: they type who with, see who pays what, and send the receipt in the same step.
//   BASE_URL=http://localhost:3000 node e2e/split.cjs     (ONLY=alone,personal while working on one part)
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ONLY = process.env.ONLY?.split(',');
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

/** Somebody past setup, on Free. `people` are in "Home" with them: a name, or { name, account }. */
function state({ people = [], shared = true, expenses = [], events = [] } = {}) {
  const now = Date.now(), me = { id: 'me', name: 'Alex' };
  return {
    v: 1, profile: { name: 'Alex', onboarded: true, currency: 'EUR' },
    spaces: [
      { id: 'p1', name: 'Personal', kind: 'personal', createdAt: now - 9e6, owner: 'me', members: [me] },
      ...(shared ? [{ id: 'h1', name: 'Home', kind: 'couple', createdAt: now - 8e6, owner: 'me', members: [me, ...people.map((x, i) => ({ id: `m${i}`, ...(typeof x === 'string' ? { name: x } : x) }))] }] : []),
    ],
    events, availability: [], tasks: [], shopping: [], notes: [], polls: [], expenses, settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], activeSpaceId: null,
  };
}

async function open(b, st, { lang, ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/London', ...opts });
  ctx.setDefaultTimeout(10000);
  await ctx.addInitScript(([s, l]) => {
    if (!localStorage.getItem('wcw-data-v1')) localStorage.setItem('wcw-data-v1', s);
    if (l) localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l }));
  }, [JSON.stringify(st), lang]);
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}
const done = async ({ ctx, errors }, tag) => { ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close(); };
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const home = async (p) => (await saved(p)).spaces.find((x) => x.id === 'h1').members.map((m) => m.name).join(', ');
const costs = async (p, id = 'h1') => { await p.goto(`${B}/app/space?id=${id}&tab=money`); await p.locator('main').getByRole('button', { name: 'Add a cost' }).waitFor(); };
const formOf = (p) => p.getByRole('dialog').filter({ has: p.getByRole('textbox', { name: /^What for/ }) }).last();
/** Once it stands where it stays: while a sheet slides in, or rows in it make room, a tap can go beside it. Counted in the page's own frames, and while something still moves it doesn't stand: on a busy machine two looks 70 ms apart can fall into the same frame. */
const stands = (x) => x.evaluate(async (el) => {
  const moves = () => document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime < 2000);
  for (let last = '', still = 0, i = 0; still < 3 && i < 240; i++) {
    await new Promise(requestAnimationFrame);
    const now = JSON.stringify(el.getBoundingClientRect());
    still = now === last && !moves() ? still + 1 : 0;
    last = now;
  }
}).then(() => x);
const tap = async (x) => { await x.waitFor(); await (await stands(x)).tap(); };
const formUp = async (p) => { const f = formOf(p); await f.waitFor(); await stands(f.getByRole('textbox', { name: /^What for/ })); return f; };
const question = (f) => f.getByRole('group', { name: 'Split the bill?' });
const withWhom = (f) => f.getByRole('group', { name: 'Who with?' });
const pressed = (x) => x.getAttribute('aria-pressed').then((v) => v === 'true');
const receipt = (p) => p.locator('.poll-card-preview img');
const noSheet = (p) => p.waitForFunction(() => !document.querySelector('dialog[open]'));
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/split-${name}.png` }); } };

// ---------- alone in a space, from the button ----------
async function alone(b) {
  const o = await open(b, state()), { p } = o;
  await costs(p);
  await tap(p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }));
  const f = await formUp(p);
  ok(await f.getByRole('heading', { name: 'Split a bill' }).count() === 1, 'alone in a space, "Split a bill" stands beside "Add a cost" and opens its form');
  ok(await pressed(question(f).getByRole('button', { name: 'Split', exact: true })), 'Split is chosen already');
  const name = withWhom(f).getByRole('textbox');
  ok(await name.count() === 1 && await f.getByRole('textbox', { name: /^What for/ }).evaluate((x) => x === document.activeElement), 'it asks who with, and starts at what it was for');
  ok(!(await f.getByRole('group', { name: 'Paid by' }).count()) && !(await f.getByRole('button', { name: /share the receipt/ }).count()), 'nothing about shares before there is anybody to share with');
  await f.getByRole('textbox', { name: /^What for/ }).fill('Pizza 24');
  await name.fill('Petra');
  await f.getByText('€12 each').waitFor();
  ok(await f.getByRole('group', { name: 'Paid by' }).getByRole('button').allInnerTexts().then((x) => x.join()) === 'Me,Petra', 'a typed name counts at once: who paid, and what each one pays');
  ok(await home(p) === 'Alex', 'nothing is saved while typing');
  await shot(p, 'alone');
  await tap(f.getByRole('button', { name: 'Add and share the receipt' }));
  await receipt(p).waitFor();
  const alt = await receipt(p).getAttribute('alt');
  ok(alt === 'Receipt: Pizza, €24. Petra to Alex €12.', `one tap adds it and opens the receipt: ${alt}`);
  const d = await saved(p), cost = d.expenses[0];
  const petra = d.spaces.find((x) => x.id === 'h1').members.find((m) => m.name === 'Petra');
  ok(await home(p) === 'Alex, Petra' && cost.spaceId === 'h1' && cost.shares.length === 2 && cost.shares.every((x) => x.amountMinor === 1200 && ['me', petra.id].includes(x.memberId)), 'Petra is in the space now, with half of it');
  ok(!(await p.locator('.astryx-toast').filter({ visible: true }).count()), 'no message lies over the receipt');
  await shot(p, 'alone-receipt');
  await tap(p.getByRole('dialog').last().getByRole('button', { name: 'Close' }));
  await noSheet(p);
  const toast = p.locator('.astryx-toast').filter({ hasText: 'Pizza' });
  await toast.waitFor();
  ok(true, 'with the receipt closed, the message says what was added');
  ok(!(await p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }).count()), 'with two in the space every cost asks it, so the extra button goes');
  await tap(toast.getByRole('button', { name: 'Undo' }));
  await p.waitForFunction(() => !JSON.parse(localStorage.getItem('wcw-data-v1')).expenses.length);
  ok(await home(p) === 'Alex', 'Undo takes the cost back, and Petra with it');
  await done(o, 'alone');
}

// ---------- the same in the form everybody opens ----------
async function form(b) {
  const o = await open(b, state()), { p } = o;
  await costs(p);
  const add = async (words) => { await tap(p.locator('main').getByRole('button', { name: 'Add a cost' })); const f = await formUp(p); await f.getByRole('textbox', { name: /^What for/ }).fill(words); return f; };
  let f = await add('Shoes 80');
  ok(await pressed(question(f).getByRole('button', { name: 'Not split' })) && !(await withWhom(f).count()), 'alone, a cost is yours until you say it is split');
  const below = async () => (await f.getByRole('group', { name: 'When' }).boundingBox()).y - (await question(f).boundingBox()).y;
  ok(await below() > 0 && (await question(f).boundingBox()).y > (await f.getByRole('textbox', { name: /^Amount/ }).boundingBox()).y, 'the question stands under the amount, before the day');
  await tap(f.locator('button[type="submit"]'));
  await noSheet(p);
  let d = await saved(p);
  ok(d.expenses[0].title === 'Shoes' && d.expenses[0].shares.length === 1 && await home(p) === 'Alex', 'not split: all of it yours, and nobody new');

  f = await add('Dinner 90');
  await tap(question(f).getByRole('button', { name: 'Split', exact: true }));
  const names = withWhom(f).getByRole('textbox');
  await names.first().waitFor();
  await p.waitForFunction(() => document.activeElement?.matches('[role="group"] input'));
  ok(true, 'Split asks who with, ready to type');
  await tap(f.locator('button[type="submit"]'));
  await f.getByText('Type who you split it with.').first().waitFor();
  ok(await names.first().getAttribute('aria-invalid') === 'true' && (await saved(p)).expenses.length === 1, 'without a name it says so at the name, and saves nothing');
  await names.first().fill('Petra');
  await p.keyboard.press('Enter');
  ok(await f.isVisible() && !(await names.first().evaluate((x) => x === document.activeElement)), 'Return puts the keyboard away, it doesn’t send the form');
  await tap(withWhom(f).getByRole('button', { name: 'Add another person' }));
  await names.nth(1).fill('Tom');
  await f.getByText('€30 each').waitFor();
  ok(true, 'a third person: everybody’s part follows');
  await tap(f.getByRole('button', { name: 'Remove Tom' }));
  await f.getByText('€45 each').waitFor();
  ok(await names.count() === 1, 'and goes again with the x');
  await tap(question(f).getByRole('button', { name: 'Not split' }));
  ok(!(await withWhom(f).count()) && !(await f.getByText('each').count()), 'Not split puts all of that away');
  await tap(question(f).getByRole('button', { name: 'Split', exact: true }));
  ok(await names.first().inputValue() === 'Petra', 'and Split brings back what was typed');
  await tap(f.getByRole('group', { name: 'Paid by' }).getByRole('button', { name: 'Petra' }));
  await tap(f.locator('button[type="submit"]'));
  await noSheet(p);
  d = await saved(p);
  const petra = d.spaces.find((x) => x.id === 'h1').members.find((m) => m.name === 'Petra')?.id;
  ok(petra && d.expenses[0].paidBy === petra && d.expenses[0].shares.length === 2 && await home(p) === 'Alex, Petra', 'Petra can be the one who paid; Tom, taken out again, isn’t added');
  await tap(p.locator('.astryx-toast').getByRole('button', { name: 'Undo' }));
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).expenses.length === 1);
  ok(await home(p) === 'Alex', 'Undo takes both back');

  // A cost that was only yours can be split later on.
  await tap(p.locator('main').getByText('Shoes').first());
  f = await formUp(p);
  await tap(question(f).getByRole('button', { name: 'Split', exact: true }));
  await names.first().fill('Petra');
  await tap(f.getByRole('group', { name: 'How to split' }).getByRole('button', { name: 'By what each had' }));
  await f.getByRole('textbox', { name: 'You had' }).fill('50');
  await f.getByRole('textbox', { name: 'Petra had' }).fill('30');
  ok(!(await f.getByRole('button', { name: /share the receipt/ }).count()), 'a cost that is changed has one button, as before');
  await tap(f.locator('button[type="submit"]'));
  await noSheet(p);
  d = await saved(p);
  ok(d.expenses.length === 1 && d.expenses[0].shares.map((x) => x.amountMinor).sort().join() === '3000,5000' && await home(p) === 'Alex, Petra', 'a saved cost can be split afterwards, also by what each had');
  await done(o, 'form');
}

// ---------- as many as Free holds ----------
async function full(b) {
  const o = await open(b, state()), { p } = o;
  await costs(p);
  await tap(p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }));
  const f = await formUp(p), names = withWhom(f).getByRole('textbox'), more = withWhom(f).getByRole('button', { name: 'Add another person' });
  await f.getByRole('textbox', { name: /^What for/ }).fill('Cabin 400');
  ok(!(await more.count()), 'the next one is asked for once the first has a name');
  for (const [i, n] of ['Petra', 'Tom', 'Eva'].entries()) { if (i) await tap(more); await names.nth(i).fill(n); }
  await f.getByText('€100 each').waitFor();
  await tap(more);
  await f.getByText(/^Free spaces hold up to 4 people/).first().waitFor();
  ok(await names.count() === 3, 'a full space says so where a fifth person would go');
  await tap(f.locator('button[type="submit"]'));
  await noSheet(p);
  ok(await home(p) === 'Alex, Petra, Tom, Eva', 'and the four who fit are saved');
  await done(o, 'full');
}

// ---------- a personal space ----------
async function personal(b) {
  const o = await open(b, state({ people: ['Jamie'] })), { p } = o;
  await costs(p, 'p1');
  ok(!(await p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }).count()), 'a personal space has no "Split a bill" button: nobody can join it');
  await tap(p.locator('main').getByRole('button', { name: 'Add a cost' }));
  const f = await formUp(p);
  await f.getByRole('textbox', { name: /^What for/ }).fill('Taxi 18');
  await tap(question(f).getByRole('button', { name: 'Split', exact: true }));
  await f.getByText(/^Your personal space is just for you/).waitFor();
  await tap(f.locator('button[type="submit"]'));
  await f.getByRole('alert').filter({ hasText: 'Your personal space is just for you' }).first().waitFor();
  ok(!(await saved(p)).expenses.length, 'a personal space can’t split: it says why, and saves nothing by mistake');
  await tap(f.getByRole('group', { name: 'Space' }).getByRole('button', { name: 'Home' }));
  await f.getByText('€9 each').waitFor();
  ok(await f.getByRole('textbox', { name: /^What for/ }).inputValue() === 'Taxi 18' && await pressed(question(f).getByRole('button', { name: 'Split', exact: true })), 'a tap on a space takes the cost there, with what was typed');
  await tap(f.locator('button[type="submit"]'));
  await p.waitForURL(/id=h1&tab=money/);
  const d = await saved(p);
  ok(d.expenses[0].spaceId === 'h1' && d.expenses[0].shares.length === 2, 'it is saved there, and you land there');
  await done(o, 'personal');

  const q = await open(b, state({ shared: false })), { p: r } = q;
  await r.goto(`${B}/app/budget`);
  await r.locator('main').getByRole('button', { name: 'Add a cost' }).waitFor();
  ok(!(await r.locator('main').getByRole('button', { name: 'Split a bill', exact: true }).count()), 'nor has its Budget page');
  await tap(r.locator('main').getByRole('button', { name: 'Add a cost' }));
  const g = await formUp(r);
  await tap(question(g).getByRole('button', { name: 'Split', exact: true }));
  await tap(g.getByRole('link', { name: 'Create a space' }));
  await r.waitForURL(/\/app\/spaces/);
  await noSheet(r);
  await tap(r.locator('main').getByRole('button', { name: 'New', exact: true }));
  await r.getByRole('dialog').last().getByRole('textbox').first().waitFor();
  ok(true, 'without a shared space it leads to where one is made, and the form is out of the way there');
  await done(q, 'no shared space');
}

// ---------- the Budget page ----------
async function budget(b) {
  const o = await open(b, state()), { p } = o;
  await p.goto(`${B}/app/budget?space=h1`);
  await tap(p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }));
  const f = await formUp(p);
  await f.getByRole('textbox', { name: /^What for/ }).fill('Cinema 30');
  await withWhom(f).getByRole('textbox').fill('Petra');
  await tap(f.getByRole('button', { name: 'Add and share the receipt' }));
  await receipt(p).waitFor();
  ok(await receipt(p).getAttribute('alt') === 'Receipt: Cinema, €30. Petra to Alex €15.' && new URL(p.url()).pathname.startsWith('/app/budget'), 'the Budget page has the button too, and stays where it is');
  await tap(p.getByRole('dialog').last().getByRole('button', { name: 'Close' }));
  await noSheet(p);
  ok(!(await p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }).count()), 'it goes once somebody is there');
  await done(o, 'budget');
}

// ---------- with others in the space ----------
async function others(b) {
  const o = await open(b, state({ people: [{ name: 'Jamie', account: true }, 'Sam'] })), { p } = o;
  await costs(p);
  ok(!(await p.locator('main').getByRole('button', { name: 'Split a bill', exact: true }).count()), 'with others in the space "Add a cost" is enough');
  await tap(p.locator('main').getByRole('button', { name: 'Add a cost' }));
  const f = await formUp(p);
  await f.getByRole('textbox', { name: /^What for/ }).fill('Dinner 60');
  ok(await pressed(question(f).getByRole('button', { name: 'Split', exact: true })) && !(await withWhom(f).count()), 'with others it is split unless you say otherwise');
  const y = (x) => x.boundingBox().then((r) => r.y);
  const order = await Promise.all([f.getByRole('textbox', { name: /^Amount/ }), f.getByRole('group', { name: 'Paid by' }), question(f), f.getByRole('group', { name: 'Split equally between' }), f.getByRole('group', { name: 'When' })].map(y));
  ok(order.every((v, i) => !i || v > order[i - 1]), `the bill comes first: amount, who paid, split, between whom, then the day (${order.map(Math.round).join(', ')})`);
  const share = f.getByRole('button', { name: 'Add and share the receipt' });
  ok(await share.count() === 1, 'Sam has no account and won’t see it in the app: the receipt is offered with the button');
  await shot(p, 'others');
  await tap(f.getByRole('group', { name: 'Split equally between' }).getByRole('button', { name: 'Sam' }));
  ok(!(await share.count()), 'between two who both have the app there is nothing to send');
  // By what each had: a bill needs somebody who has to pay somebody else.
  const how = f.getByRole('group', { name: 'How to split' }), paid = f.getByRole('group', { name: 'Paid by' });
  await tap(how.getByRole('button', { name: 'By what each had' }));
  await tap(paid.getByRole('button', { name: 'Sam' }));
  await f.getByRole('textbox', { name: 'Sam had' }).fill('60');
  ok(!(await share.count()), 'Sam paid for what only Sam had: there is no bill between people, so no receipt');
  await f.getByRole('textbox', { name: 'You had' }).fill('20');
  ok(await share.count() === 1, 'as soon as you had something too, there is');
  await f.getByRole('textbox', { name: 'You had' }).fill('');
  await f.getByRole('textbox', { name: 'Sam had' }).fill('');
  await tap(paid.getByRole('button', { name: 'Me', exact: true }));
  await tap(how.getByRole('button', { name: 'Equally' }));
  await tap(question(f).getByRole('button', { name: 'Not split' }));
  ok(!(await f.getByRole('group', { name: 'Split equally between' }).count()) && !(await share.count()), 'Not split: the rest about splitting goes');
  await f.getByText('It stays with whoever paid. Everyone here still sees it.').waitFor();
  await tap(question(f).getByRole('button', { name: 'Split', exact: true }));
  await tap(f.getByRole('group', { name: 'Split equally between' }).getByRole('button', { name: 'Sam' }));
  await tap(share);
  await receipt(p).waitFor();
  const alt = await receipt(p).getAttribute('alt');
  ok(alt.includes('Jamie to Alex €20') && alt.includes('Sam to Alex €20'), `it adds and shares in one step: ${alt}`);
  ok(await home(p) === 'Alex, Jamie, Sam', 'nobody new came in');
  await done(o, 'others');
}

// ---------- the page version of Add, and offline ----------
async function page(b) {
  const o = await open(b, state()), { p } = o;
  await p.goto(`${B}/app/add?type=expense`);
  const f = p.locator('main form');
  await f.getByRole('textbox', { name: /^What for/ }).fill('Tea 8');
  const space = f.getByRole('group', { name: 'Space' });
  await tap(space.getByRole('button', { name: 'Home' }));
  await tap(question(f).getByRole('button', { name: 'Split', exact: true }));
  await withWhom(f).getByRole('textbox').fill('Petra');
  await tap(f.getByRole('button', { name: 'Add and share the receipt' }));
  await receipt(p).waitFor();
  ok(await receipt(p).getAttribute('alt') === 'Receipt: Tea, €8. Petra to Alex €4.', 'the page version of Add does the same');
  await tap(p.getByRole('dialog').last().getByRole('button', { name: 'Close' }));
  await noSheet(p);
  // Added without it: the message has Share, as Help says ("How do I split a bill?" opens this page).
  await p.goto(`${B}/app/add?type=expense`);
  await f.getByRole('textbox', { name: /^What for/ }).fill('Cake 12');
  await tap(space.getByRole('button', { name: 'Home' }));
  await tap(f.locator('button[type="submit"]'));
  await tap(p.locator('.astryx-toast').filter({ hasText: 'Cake' }).getByRole('button', { name: 'Share' }));
  await receipt(p).waitFor();
  ok(await receipt(p).getAttribute('alt') === 'Receipt: Cake, €12. Petra to Alex €6.', 'and its message has the receipt one tap away');
  await done(o, 'page');
}

// ---------- small phones, every language ----------
async function fits(b) {
  await Promise.all(['en', 'cs', 'pl', 'uk', 'bg'].map(async (lang) => {
    const M = lang === 'en' ? {} : require(`../src/lib/i18n/messages/${lang}.json`), t = (k) => M[k] ?? k;
    const o = await open(b, state(), { lang, viewport: { width: 320, height: 640 }, colorScheme: 'dark' }), { p } = o;
    await p.goto(`${B}/app/budget?space=h1`);
    await tap(p.locator('main').getByRole('button', { name: t('Split a bill'), exact: true }));
    const f = p.getByRole('dialog').last();
    await f.locator('input').first().waitFor();
    await stands(f.locator('input').first());
    await f.locator('input').first().fill('Pizza 1249,50');
    const names = f.getByRole('group', { name: t('Who with?') });
    await names.getByRole('textbox').first().fill('Aleksandra');
    await tap(names.getByRole('button', { name: t('Add another person') }));
    await names.getByRole('textbox').nth(1).fill('Володимир');
    await f.getByRole('button', { name: t('Add and share the receipt') }).waitFor();
    // Everything that is cut or reaches past the edge; a strip of chips may scroll.
    const out = await f.evaluate((d) => [...d.querySelectorAll('button, label, h2, p, span')].filter((x) => x.offsetWidth && !x.closest('.chip-strip') && (x.getBoundingClientRect().right > innerWidth + 0.5 || (x.matches('button, button *, h2') && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== 'visible'))).map((x) => x.textContent.trim().slice(0, 40)));
    ok(!out.length && (await p.evaluate(() => document.documentElement.scrollWidth)) <= 320, `${lang}: the form fits at 320 px ${[...new Set(out)].join(' | ')}`);
    const chips = await f.getByRole('group', { name: t('Split the bill?') }).evaluate((g) => { const strip = g.closest('.chip-strip'); return strip.scrollWidth <= strip.clientWidth + 1; });
    ok(chips, `${lang}: both answers show without scrolling`);
    if (SHOTS) for (const [n, top] of [['top', 0], ['end', 9999]]) { await f.evaluate((d, y) => { const box = [d, ...d.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)); if (box) box.scrollTop = y; }, top); await shot(p, `320-${lang}-${n}`); }
    await done(o, lang);
  }));
}

// ---------- a plan's cost, alone in the space ----------
async function plan(b) {
  const start = new Date(); start.setHours(20, 0, 0, 0);
  const o = await open(b, state({ events: [{ id: 'e1', spaceId: 'h1', title: 'Dinner', start: start.getTime(), end: start.getTime() + 36e5, allDay: false, rsvp: { me: 'going' } }] })), { p } = o;
  await p.goto(`${B}/app/calendar`);
  await tap(p.locator('main').getByText('Dinner').first());
  await tap(p.getByRole('dialog').last().getByRole('button', { name: /^Split a cost|^Add what it cost/ }));
  const f = formOf(p), split = question(f).getByRole('button', { name: 'Split', exact: true });
  // With "Costs together" on (as on the live app) a plan's cost asks for the amount only, and the whole form is behind "More options".
  const more = p.getByRole('button', { name: 'More options', exact: true });
  await split.or(more).first().waitFor();
  if (await more.count()) await tap(more);
  await tap(split);
  await withWhom(f).getByRole('textbox').fill('Petra');
  await f.getByRole('textbox', { name: /^Amount/ }).fill('40');
  await f.getByText('€20 each').waitFor();
  ok(!(await f.getByText(/^The people going to/).count()), 'nothing about “the people going” over an empty place: only you are there');
  await done(o, 'plan');
}

const PARTS = { alone, form, full, personal, budget, others, page, plan, fits };
(async () => {
  const b = await chromium.launch(WIDEST);
  for (const [name, part] of Object.entries(PARTS)) if (!ONLY || ONLY.includes(name)) { console.log(`\n${name}`); await part(b); }
  await b.close();
  console.log('\nSPLITTING A BILL PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
