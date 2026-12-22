// Costs without the debt talk (WCW-217), in a build with NEXT_PUBLIC_COSTS_TOGETHER=beta:
//   a plan's cost needs only the amount and is split between the people who were there; "My treat"
//   never moves the balance; the turn hint appears once someone has treated; the covered person
//   gets a thank-you, not a bill; ideas fit the free time and the money; the month shows what an
//   hour together cost. No "owe", no "Remind", no red or orange money anywhere on the way.
// Run through scripts/e2e-meals.mjs (one build for both betas).
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const H = 3_600_000, D = 24 * H;

const T = {
  en: { opts: { locale: 'en-GB', timezoneId: 'Europe/Prague' }, plan: 'Ramen night', walk: 'Walk up the hill', dinner: 'Dinner', add: 'Add what it cost', amount: 'What did it come to?', covered: 'I covered it', treat: 'My treat', more: 'Add a cost', hint: 'Robin might like to get this one', thanks: 'Say thanks', free: 'For free', upTo: 'Up to CZK\\s1,', bad: /\bowes?\b|\bdebt|remind/i, dinnerCard: /“Dinner” is Robin’s treat/, whatFor: 'What for', amt: 'Amount', forWho: 'Who is it for?', save: /^Add CZK/ },
  cs: { opts: { locale: 'cs-CZ', timezoneId: 'Europe/Prague' }, plan: 'Večer na ramenu', walk: 'Procházka na kopec', dinner: 'Večeře', add: 'Přidat, kolik to stálo', amount: 'Kolik to dělalo?', covered: 'Platím to já', treat: 'Zvu já', more: 'Přidat výdaj', hint: 'Tentokrát možná Robin', thanks: 'Poděkovat', free: 'Zdarma', upTo: 'Do 1', bad: /dluž|dluh|připomen/i, dinnerCard: /Robin tě zve: „Večeře“/, whatFor: 'Za co', amt: 'Částka', forWho: 'Pro koho je?', save: /^Přidat .*Kč/ },
};

function state(t) {
  const now = Date.now();
  const day = (off, h) => { const d = new Date(now + off * D); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const me = { id: 'me', name: 'Alex' };
  const all = (id, amountMinor) => [{ memberId: id, amountMinor }];
  const free = (memberId, i, off, a, b) => ({ id: `f${memberId}${i}`, spaceId: 'h1', memberId, start: day(off, a), end: day(off, b), status: 'free' });
  return {
    v: 1, profile: { name: 'Alex', onboarded: true, currency: 'CZK' },
    spaces: [
      { id: 'p1', name: 'Personal', kind: 'personal', createdAt: now - 9e6, owner: 'me', members: [me] },
      { id: 'h1', name: t === T.cs ? 'Domov' : 'Home', kind: 'couple', createdAt: now - 8e6, owner: 'me', members: [me, { id: 'r', name: 'Robin' }, { id: 's', name: 'Sam' }] },
    ],
    // Finished an hour ago, so the test never depends on the time of day (or the day of the month).
    events: [
      { id: 'e1', spaceId: 'h1', title: t.plan, start: now - 3 * H, end: now - H, allDay: false, rsvp: { me: 'going', r: 'going', s: 'no' } },
      { id: 'e2', spaceId: 'h1', title: t.walk, start: now - 7 * H, end: now - 4 * H, allDay: false, rsvp: { me: 'going', r: 'going' } },
    ],
    availability: ['me', 'r', 's'].flatMap((m) => [free(m, 1, 1, 14, 18), free(m, 2, 2, 18, 22)]),
    tasks: [], shopping: [], notes: [], polls: [],
    expenses: [
      { id: 'x1', spaceId: 'h1', title: t.dinner, paidBy: 'r', currency: 'CZK', totalMinor: 64000, shares: all('r', 64000), date: iso(now - 2 * D), treat: true },
      { id: 'x2', spaceId: 'h1', title: 'Kino', paidBy: 'me', currency: 'CZK', totalMinor: 52000, shares: all('me', 52000), date: iso(now - 9 * D), treat: true },
      { id: 'x3', spaceId: 'h1', title: 'Brunch', paidBy: 'me', currency: 'CZK', totalMinor: 48000, shares: all('me', 48000), date: iso(now - 16 * D), treat: true },
      { id: 'x4', spaceId: 'h1', title: 'Pizza', paidBy: 's', currency: 'CZK', totalMinor: 39000, shares: all('s', 39000), date: iso(now - 20 * D), treat: true },
      { id: 'x5', spaceId: 'h1', title: 'Sushi', paidBy: 's', currency: 'CZK', totalMinor: 70000, shares: all('s', 70000), date: iso(now - 1 * D), treat: true },
    ],
    settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], activeSpaceId: null,
  };
}

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const sheet = (p) => p.getByRole('dialog').filter({ visible: true }).last();

async function run(b, lang) {
  const t = T[lang];
  const ctx = await quiet(b, { ...devices['iPhone 13'], ...t.opts });
  const st = state(t);
  await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-data-v1')) localStorage.setItem('wcw-data-v1', s); }, JSON.stringify(st));
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // The opening curtain covers a fresh page for a moment: pictures wait for it to lift.
  const shot = async (name) => { if (SHOTS) { await p.waitForTimeout(/^[27]/.test(name) ? 3500 : 700); await p.screenshot({ path: `${SHOTS}/together-${lang}-${name}.png` }); } };
  const words = async (where) => ok(!t.bad.test(await p.locator('main').innerText()) && !(await p.locator('.money-neg').count()), `${lang}: no debt words or colours on ${where}`);

  // ---------- Today: a thank-you, not a bill ----------
  await p.goto(B + '/app');
  const card = p.getByTestId('thanks-card');
  await card.waitFor();
  // Newest first: Sam's sushi, then Robin's dinner.
  await card.getByRole('button', { name: t.thanks }).click();
  ok((await store(p)).expenses.find((e) => e.id === 'x5').thanks?.[0] === 'me', `${lang}: one tap says thanks`);
  await card.getByRole('button').last().click();
  await card.getByText(t.dinnerCard).waitFor();
  ok(!/\d{3}/.test(await card.innerText()), `${lang}: the thank-you card names no amount`);
  await card.scrollIntoViewIfNeeded();
  await shot('1-thanks');
  await words('Today');

  // ---------- The plan's cost: only the amount ----------
  await p.goto(B + '/app/space?id=h1&tab=money');
  const ask = p.getByTestId('plan-cost');
  await ask.getByText(t.plan).waitFor();
  await shot('2-costs-before');
  await ask.getByRole('button', { name: t.add }).click();
  const there = await sheet(p).getByTestId('were-there').innerText();
  ok(/Robin/.test(there) && !/Sam/.test(there), `${lang}: who was there comes from the plan`);
  await sheet(p).getByTestId('turn-hint').getByText(t.hint).waitFor();
  ok(true, `${lang}: the hint goes to whoever treated least`);
  await sheet(p).getByRole('button', { name: t.covered }).click();
  ok(await sheet(p).locator('[aria-invalid="true"]').count() === 1, `${lang}: an empty amount is asked for`);
  await sheet(p).getByLabel(t.amount).fill('901');
  await shot('3-amount-only');
  await sheet(p).getByRole('button', { name: t.covered }).click();
  await p.getByTestId('hours-card').waitFor();
  let e = (await store(p)).expenses[0];
  ok(e.eventId === 'e1' && e.shares.length === 2 && e.shares.every((x) => x.amountMinor === 45050), `${lang}: 901 Kč split between the two who were there`);

  // ---------- A treat never moves the balance ----------
  const balance = () => p.getByTestId('costs-summary').innerText();
  ok(/450[.,]50/.test(await balance()), `${lang}: ahead by the other half`);
  await p.getByRole('button', { name: t.more, exact: true }).first().click();
  await sheet(p).getByLabel(t.whatFor).fill('Tea');
  await sheet(p).getByLabel(t.amt).fill('120');
  await sheet(p).getByRole('group', { name: t.forWho }).getByRole('button', { name: t.treat }).click();
  await sheet(p).getByRole('group', { name: t.forWho }).scrollIntoViewIfNeeded();
  await shot('4-my-treat');
  await sheet(p).getByRole('button', { name: t.save }).click();
  await p.waitForTimeout(600);
  e = (await store(p)).expenses[0];
  ok(e.treat === true && e.shares.length === 1 && /450[.,]50/.test(await balance()), `${lang}: a treat stays out of the balance`);
  await p.evaluate(() => window.scrollTo(0, 0));
  await shot('5-costs-list');
  await words('Costs');
  await p.getByTestId('hours-card').scrollIntoViewIfNeeded();
  const hours = await p.getByTestId('hours-card').innerText();
  if (new Date(Date.now() - 7 * H).getMonth() === new Date().getMonth()) ok(/180/.test(hours) && /901/.test(hours), `${lang}: 901 Kč over 5 hours is 180 an hour, and treats without a plan don't count`);
  await p.getByTestId('hours-card').evaluate((x) => window.scrollBy(0, x.getBoundingClientRect().top - 90));
  await shot('6-hours');

  // ---------- Ideas that fit the time and the money ----------
  await p.goto(B + '/app/find-time');
  const ideas = p.getByTestId('affordable');
  await ideas.waitFor();
  await ideas.evaluate((x) => window.scrollBy(0, x.getBoundingClientRect().top - 90));
  await shot('7-ideas');
  await ideas.getByRole('button', { name: t.free, exact: true }).click();
  ok(!/Kč|CZK/.test(await ideas.getByRole('list').innerText()), `${lang}: free means free`);
  await ideas.getByRole('button', { name: new RegExp('^' + t.upTo) }).last().click();
  const name = await ideas.getByRole('listitem').first().innerText();
  await ideas.getByRole('listitem').first().getByText(name.split('\n')[0]).click();
  await sheet(p).getByRole('textbox').first().waitFor();
  ok((await sheet(p).getByRole('textbox').first().inputValue()) === name.split('\n')[0], `${lang}: an idea opens as a plan in that slot`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang}: no sideways scroll`);
  ok(!errors.length, `${lang}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  await Promise.all(['en', 'cs'].map((l) => run(b, l)));
  await b.close();
  console.log('COSTS TOGETHER PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
