// Shared money. The Budget page (WCW-223): with Pro the month at a glance, how months
// compare, each line with its own months, spending by day, who paid what and the costs
// themselves; without Pro the costs, their total and where you stand (WCW-D130), and what a
// budget adds. Its short card on Today opens it (WCW-077, WCW-D76). Then a group order split by
// what each person had with delivery shared, and the pay-back reminder.
// Two builds, one file: a NEXT_PUBLIC_PRO_PREVIEW=1 build runs the Pro part (CI: scripts/e2e-pro.mjs).
//   BASE_URL=http://localhost:3000 node e2e/budget.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const LANGS = ['en', 'cs', 'pl', 'uk', 'bg'];
const text = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
/** As it is read aloud: without what is there for the eye only (the face that rolls says its words again). */
const aloud = (l) => l.evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove()); return c.textContent; });
const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));

// WCW-113: count digit rolls (transitions on the rolling strips) from the first paint.
const countRolls = () => {
  window.__rolls = [];
  document.addEventListener('transitionrun', (e) => { if (e.target.classList?.contains('roll-col')) window.__rolls.push(e.propertyName + e.pseudoElement); }, true);
};

/** The sample planner on Thursday 24 December 2026, 10:00 in Prague: Home with Jamie, a budget of €1,900 and three months of costs. */
async function open(b, { lang = 'en', change, ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
  ctx.setDefaultTimeout(10000);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
  await ctx.addInitScript(countRolls);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-24T10:00:00+01:00'));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  if (lang !== 'en') await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), lang);
  if (change) await p.evaluate((src) => { const d = JSON.parse(localStorage.getItem('wcw-data-v1')); new Function('d', src)(d); localStorage.setItem('wcw-data-v1', JSON.stringify(d)); }, change);
  return { ctx, p, errors, home: (await data(p)).spaces.find((x) => x.name === 'Home').id };
}

// ---------- without Pro: the costs are yours, the budget is explained ----------
async function free(b) {
  const { ctx, p, errors } = await open(b);
  ok(await p.locator('.today-widget[data-widget="balances"]').count() === 1 && await p.locator('.today-widget[data-widget="budget"]').count() === 0, 'Free, Today: one money card, where you stand (WCW-226); what a budget adds is on its own page');
  // What Pro adds to Today is said once, in the card it adds to, with the way there (WCW-226): a card of its own said it again right above.
  const ask = p.locator('.today-widget[data-widget="shifts"]').getByRole('link', { name: 'See Pro' });
  ok(await ask.count() === 1 && /\/app\/pro\?space=/.test(await ask.getAttribute('href')) && await p.locator('main a[href^="/app/pro"]').count() === 1, 'Today says once what Pro adds: in the timeline it adds to, for that space');
  ok(await p.getByTestId('today-pro').count() === 0 && (await ask.boundingBox()).height >= 44, 'and has no card only to sell, a button of 44 px or more does it');

  await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Budget' }).tap();
  await p.waitForURL('**/app/budget');
  const sum = p.getByTestId('costs-summary');
  await sum.waitFor();
  ok(/€1,535/.test(await text(sum)) && await p.getByRole('button', { name: /^Change Rent, €1,200/ }).count() === 1, `Free, Budget: this month's total and every cost of it (${(await text(sum)).slice(0, 80)})`);
  const locked = p.getByTestId('budget-locked');
  ok(/Part of Pro/.test(await text(locked)) && /\/app\/pro\?space=/.test(await locked.getByRole('link', { name: 'See Pro' }).getAttribute('href')), 'what a budget adds, said once, with the way to Pro');
  for (const id of ['budget-hero', 'budget-months', 'budget-lines', 'budget-days', 'budget-people']) ok(await p.getByTestId(id).count() === 0, `no half-shown insight: ${id}`);
  ok(await p.getByRole('button', { name: 'Edit budget' }).count() === 0, 'and no button that would only open Pro');
  await p.locator('main').getByRole('button', { name: 'Add a cost' }).tap();
  const sheet = p.getByRole('dialog').last();
  await sheet.getByRole('textbox', { name: 'What for' }).fill('Bread');
  await sheet.getByRole('textbox', { name: 'Amount' }).fill('4');
  await sheet.getByRole('button', { name: /^Add €4/ }).click();
  await p.getByRole('button', { name: /^Change Bread, €4/ }).waitFor();
  ok(/\/app\/budget/.test(p.url()) && /€1,539/.test(await text(sum)), 'adding a cost is free, and it lands on this page');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/budget-free.png`, fullPage: true });
  ok(!errors.length, `Free: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- with Pro: the page ----------
async function page(b, opts, tag) {
  const { ctx, p, errors, home } = await open(b, opts);
  const glance = p.getByTestId('budget-glance');
  ok(/€45 a day/.test(await text(glance)) && /€365 of €1,900 left/.test(await text(glance)) && (await glance.boundingBox()).height < 140, `${tag} Today: the budget in three lines (${await text(glance)})`);
  await glance.tap({ position: { x: 40, y: 30 } });
  await p.waitForURL(`**/app/budget?space=${home}`);
  const hero = p.getByTestId('budget-hero');
  await hero.waitFor();
  ok(await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Budget' }).getAttribute('aria-current') === 'page', `${tag} it opens the Budget page, a tab of its own`);

  // The month: one figure, what it leaves out, the running total against the plan.
  ok(await hero.getByRole('heading', { name: '€45 a day' }).count() === 1, `${tag} the headline is what you can still spend a day`);
  ok(/for the 8 days left, rent and bills aside\. €365 of the €1,900 month left overall\./.test(await text(hero)), `${tag} it says what that leaves out, and what is open in all`);
  const chart = hero.locator('.budget-pace[role="img"]');
  ok(/€140 of €500 for day-to-day spent so far, about €45 a day left/.test(await chart.getAttribute('aria-label')), `${tag} the chart has the same basis as the headline`);
  ok(await chart.locator('.budget-pace-ahead').count() === 1 && await chart.locator('.budget-pace-before').count() === 1 && /€181 at this pace/.test(await text(hero)), `${tag} the pace to the month's end, and the month before behind it`);
  ok(await hero.getByRole('list', { name: 'Worth knowing' }).getByRole('listitem').count() <= 2 && !/Still to pay|at this pace.*at this pace/.test(await text(hero)), `${tag} two notes at most, nothing said twice`);

  // How months compare; a bar opens its month and the whole page follows.
  const months = p.getByTestId('budget-months');
  ok(/A usual month comes to €1,670/.test(await text(months)) && /About €320 of it is day-to-day\./.test(await text(months)), `${tag} months: what a usual one comes to, and how much of it changes`);
  const bars = months.getByRole('button');
  ok(await bars.count() === 3 && await bars.last().getAttribute('aria-pressed') === 'true' && /December.*so far/.test(await bars.last().getAttribute('aria-label')), `${tag} a bar a month, this one marked as still going on`);
  await bars.nth(1).tap();
  await hero.getByRole('heading', { name: '€230 under budget' }).waitFor();
  ok(/€1,670 spent of a €1,900 budget\./.test(await text(hero)) && await hero.getByRole('button', { name: 'Add a cost' }).count() === 0, `${tag} November: how it ended, and nothing to add to it`);
  for (const title of ['Where it goes', 'When you spend', 'Who paid what', 'Costs']) ok(await p.getByRole('heading', { level: 2, name: `${title} · November` }).count() === 1, `${tag} "${title}" follows the month and says so`);
  ok(await p.getByRole('button', { name: /^Add a cost/ }).count() === 0, `${tag} a past month is there to read`);
  await hero.getByRole('button', { name: 'Later month' }).tap();
  await hero.getByRole('heading', { name: '€45 a day' }).waitFor();
  ok(await hero.getByRole('button', { name: 'Later month' }).isDisabled(), `${tag} the arrows walk the same months, and stop at this one`);

  // Where it goes: a row per line, and behind it that line's months and costs.
  const lines = p.getByTestId('budget-lines');
  ok(await lines.getByRole('listitem').count() === 4 && /Bills €195 \/ €200 €5 left · usually €150/.test(await text(lines)), `${tag} each line: spent of planned, what is left, and what is usual (energy counts as Bills)`);
  await lines.getByRole('button', { name: /^Bills:/ }).tap();
  const line = p.getByRole('dialog', { name: 'Bills' });
  await line.getByRole('heading', { name: 'Bills' }).waitFor();
  ok(/December: spent €195 of €200/.test(await text(line)) && await line.getByRole('button', { name: /^Change Energy, €195/ }).count() === 1, `${tag} a line opens to what it went on`);
  await p.waitForTimeout(500);
  await line.getByRole('button', { name: /^October/ }).tap();
  await line.getByText(/October: spent €150 of €200/).waitFor();
  ok(await line.getByRole('button', { name: /^Change Energy, €150/ }).count() === 1, `${tag} and to any month before`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/budget-line-${tag}.png` });
  await line.getByRole('button', { name: /^December/ }).tap();
  await line.getByRole('button', { name: 'Add a cost to Bills' }).tap();
  const add = p.getByRole('dialog').filter({ has: p.getByRole('textbox', { name: 'What for' }) }).last();
  await add.waitFor();
  ok(await add.getByRole('textbox', { name: 'What for' }).getAttribute('placeholder') === 'Bills', `${tag} adding from there names the cost after the category`);
  await p.waitForTimeout(700);
  ok(await add.getByRole('textbox', { name: 'Amount' }).evaluate((e) => e === document.activeElement), `${tag} and the amount is ready to type`);
  await p.keyboard.press('Escape');
  await add.waitFor({ state: 'hidden' });

  // When you spend: a day opens to its costs.
  const days = p.getByTestId('budget-days');
  ok(/21 days without spending/.test(await text(days)) && await days.getByRole('button').count() === 3, `${tag} days: the quiet ones counted, the ones with costs open`);
  await days.getByRole('button', { name: /^Wed 9 Dec/ }).tap();
  ok(await days.getByRole('button', { name: /^Change Groceries, €140/ }).count() === 1 && await days.getByRole('button', { name: /^Wed 9 Dec/ }).getAttribute('aria-pressed') === 'true', `${tag} a day shows what it went on`);

  // Who paid what: a bar each, no word about who is behind.
  const people = p.getByTestId('budget-people');
  ok(/You’re €432\.50 ahead on these costs\./.test(await text(people)) && /Jamie paid €135 less than usual\./.test(await text(people)) && !/behind|owe|debt/i.test(await text(people)), `${tag} who paid: who is ahead, never who is behind`);
  ok(await people.getByRole('listitem').count() === 2 && /You €1,200 part so far: €767\.50 Jamie €335 part so far: €767\.50/.test(await text(people)), `${tag} each with what they put in and their part so far`);

  // The costs themselves: newest or biggest first, each opens to change.
  const costs = p.getByTestId('budget-costs');
  const rows = () => costs.getByRole('button', { name: /^Change / }).evaluateAll((xs) => xs.map((x) => x.getAttribute('aria-label').replace('Change ', '')));
  ok((await rows()).join('; ') === 'Groceries, €140; Energy, €195; Rent, €1,200', `${tag} costs, newest first`);
  await costs.getByText('Biggest').tap();
  ok((await rows())[0] === 'Rent, €1,200', `${tag} or biggest first`);
  await costs.getByRole('button', { name: /^Change Energy/ }).tap();
  const edit = p.getByRole('dialog').last();
  ok(await edit.getByRole('button', { name: /^Save €195/ }).count() === 1, `${tag} a cost opens to change`);
  await p.keyboard.press('Escape');
  await edit.waitFor({ state: 'hidden' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag} nothing runs off the side`);
  if (SHOTS) { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/budget-page-${tag}.png`, fullPage: true }); }
  ok(!errors.length, `${tag} no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- with Pro: changing the budget ----------
async function editing(b, reduced) {
  const tag = reduced ? '[reduced motion] ' : '';
  const { ctx, p, errors, home } = await open(b, { reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await p.goto(`${B}/app/budget?space=${home}`);
  const hero = p.getByTestId('budget-hero');
  await hero.waitFor();
  await p.waitForTimeout(700);
  ok(await p.evaluate(() => window.__rolls.length) === 0, `${tag}money figures do not roll on first paint`);
  await p.getByRole('button', { name: 'Edit budget' }).tap();
  await p.getByRole('dialog', { name: 'Edit' }).getByRole('button', { name: 'Change the budget' }).tap();
  const sheet = p.getByRole('dialog', { name: 'Monthly budget' });
  const amounts = sheet.getByRole('textbox', { name: /Amount/ });
  await amounts.first().waitFor();
  ok(await amounts.count() === 4, `${tag}the sheet lists the four lines with their amounts`);
  await sheet.getByRole('button', { name: 'Kids' }).click();
  ok(await amounts.last().inputValue() === '' && await amounts.last().getAttribute('inputmode') === 'decimal', `${tag}a new line starts empty, with the number keypad`);
  await sheet.getByRole('button', { name: 'Remove Kids' }).click();
  await amounts.first().fill('1100');
  ok(await sheet.getByText('€1,800').count() >= 1 && /Your part €900/.test(await text(sheet)), `${tag}the total and your part follow the typing`);
  await sheet.getByRole('button', { name: 'Fun' }).click();
  await amounts.last().fill('50');
  await sheet.getByRole('button', { name: 'Remove Eating out' }).click();
  ok(await sheet.getByText('€1,750').count() >= 1, `${tag}removing a line takes it out of the total`);
  await sheet.getByRole('button', { name: 'Save budget' }).click();
  await sheet.waitFor({ state: 'hidden' });
  await hero.getByText(/€215 of the €1,750 month left overall/).waitFor();
  const head = await aloud(hero.getByRole('heading', { level: 2 }));
  ok(/^€\d+ a day$/.test(head) && head !== '€45 a day', `${tag}the page shows the saved budget, the headline as plain text (${head})`);
  await p.waitForTimeout(200);
  const rolls = await p.evaluate(() => window.__rolls);
  if (reduced) ok(rolls.length === 0, `${tag}digits swap, nothing rolls`);
  else ok(rolls.length > 0 && rolls.every((x) => x === 'transform::before'), `a changed figure rolls its digits, and only the strip moves (${rolls.length})`);
  const saved = (await data(p)).budgets.find((x) => x.spaceId === home);
  ok(saved.monthlyMinor === 175000 && saved.categories.map((c) => c.name).join() === 'Rent,Bills,Groceries,Fun', `${tag}the budget is the sum of its lines`);
  if (!reduced) {
    // The sheet open here while somebody changes the budget, in a second window (WCW-268): of each only what was changed.
    const other = await ctx.newPage();
    await other.clock.setFixedTime(new Date('2026-12-24T10:00:00+01:00'));
    await other.goto(`${B}/app/budget?space=${home}`);
    const sheetOn = async (page) => {
      await page.getByRole('button', { name: 'Edit budget' }).tap();
      await page.getByRole('dialog', { name: 'Edit' }).getByRole('button', { name: 'Change the budget' }).tap();
      await page.getByRole('dialog', { name: 'Monthly budget' }).getByRole('textbox', { name: /Amount/ }).first().waitFor();
      return page.getByRole('dialog', { name: 'Monthly budget' });
    };
    const mine = await sheetOn(p), theirs = await sheetOn(other);
    await mine.getByRole('textbox', { name: /Amount/ }).nth(3).fill('80');
    await theirs.getByRole('textbox', { name: /Amount/ }).first().fill('1200');
    await theirs.getByRole('button', { name: 'Remove Bills' }).click();
    await theirs.getByRole('button', { name: 'Save budget' }).click();
    await theirs.waitFor({ state: 'hidden' });
    await hero.getByText(/€1,/).first().waitFor();
    await mine.getByRole('button', { name: 'Save budget' }).click();
    await mine.waitFor({ state: 'hidden' });
    const both = (await data(p)).budgets.find((x) => x.spaceId === home);
    ok(both.categories.map((c) => `${c.name} ${c.plannedMinor / 100}`).join() === `Rent 1200,Groceries ${saved.categories[2].plannedMinor / 100},Fun 80` && both.monthlyMinor === both.categories.reduce((n, c) => n + c.plannedMinor, 0), `a budget changed meanwhile keeps that, and gets what was changed here (${both.categories.map((c) => c.name + ' ' + c.plannedMinor / 100).join(', ')})`);
    await other.close();
  }
  ok(!errors.length, `${tag}no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- with Pro: no budget yet, no costs yet, alone ----------
async function starting(b) {
  const none = await open(b, { change: 'd.budgets = []' });
  await none.p.goto(`${B}/app/budget?space=${none.home}`);
  await none.p.getByText('What do you share each month?').waitFor();
  ok(/€1,535/.test(await text(none.p.getByTestId('budget-hero'))) && await none.p.getByTestId('budget-months').count() === 1, 'no budget yet: what was spent and how months compare are there already');
  await none.p.getByRole('button', { name: 'Use your usual €1,670' }).tap();
  await none.p.getByRole('button', { name: 'Edit budget' }).waitFor();
  ok((await data(none.p)).budgets[0].monthlyMinor === 167000, 'one tap takes over what a month usually comes to');
  ok(!none.errors.length, `starting: no page errors ${none.errors.join(' | ')}`);
  await none.ctx.close();

  const empty = await open(b, { change: 'd.budgets = []; d.expenses = []; d.settlements = []' });
  await empty.p.goto(`${B}/app/budget?space=${empty.home}`);
  await empty.p.getByRole('heading', { name: 'No costs yet' }).waitFor(); // by its heading: the same words are read out too, a moment later
  ok(await empty.p.locator('main').getByRole('button', { name: 'Add a cost' }).count() === 1 && await empty.p.getByTestId('budget-hero').count() === 0, 'nothing spent yet: one thing to do, no empty charts');
  await empty.ctx.close();
}

// ---------- with Pro: a longer history than the bars show, a month that has just begun, its last day ----------
async function otherDays(b) {
  // Costs since March, no budget yet.
  const { ctx, p, errors, home } = await open(b, { change: `
    const one = d.expenses.find((e) => e.title === 'Rent');
    const groceries = (month, euros) => ({ ...one, id: 'old-' + month, title: 'Groceries', date: '2026-' + month + '-10', totalMinor: euros * 100, shares: one.shares.map((x) => ({ ...x, amountMinor: euros * 50 })) });
    d.expenses.push(...['03', '04', '05', '06', '07', '08', '09'].map((month, i) => groceries(month, 100 + 100 * i)));
    d.budgets = [];` });
  await p.goto(`${B}/app/budget?space=${home}`);
  const hero = p.getByTestId('budget-hero'), months = p.getByTestId('budget-months');
  await hero.waitFor();
  const usual = async () => (await text(p.getByRole('button', { name: /^Use your usual/ }))).match(/€[\d,]+/)[0];
  const first = await usual();
  ok((await text(months)).includes(`A usual month comes to ${first}`), `one usual month on the page, whoever says it (${first}; ${(await text(months)).slice(0, 60)})`);
  const name = hero.locator('.budget-turn > .astryx-text');
  const walk = async (label) => {
    const button = hero.getByRole('button', { name: label }), seen = [];
    while (await button.isEnabled()) {
      const was = await name.innerText();
      await button.tap();
      await p.waitForFunction((w) => document.querySelector('.budget-turn > .astryx-text').textContent !== w, was);
      seen.push(await name.innerText());
    }
    return seen.join(' ');
  };
  const back = await walk('Earlier month');
  ok(back === 'November October September August July June May April March', `the arrows go back to the first month with a cost (${back})`);
  ok(await usual() === first, 'what is usual is about now, whichever month you look at');
  const on = await walk('Later month');
  ok(on === 'April May June July August September October November December', `and come back a month at a time, also from before the bars (${on})`);
  ok(!errors.length, `longer history: no page errors ${errors.join(' | ')}`);
  await ctx.close();

  // The last day of the month, then the first of the next.
  const turn = await open(b);
  const at = async (day) => { await turn.p.clock.setFixedTime(new Date(`${day}T10:00:00+01:00`)); await turn.p.goto(`${B}/app/budget?space=${turn.home}`); await turn.p.getByTestId('budget-hero').waitFor(); };
  await at('2026-12-31');
  const last = turn.p.getByTestId('budget-hero');
  // How far "Today" under the chart is inside it, left and right, and its middle from the dot it names.
  const mark = () => turn.p.evaluate(() => { const [t, c, d] = ['.budget-axis-today', '.budget-pace', '.budget-pace-dot'].map((x) => document.querySelector(x).getBoundingClientRect()); return [t.left - c.left, c.right - t.right, Math.abs(t.left + t.width / 2 - d.left - d.width / 2)].map(Math.round); });
  const ends = [await mark()];
  const spoken = await last.locator('.budget-pace[role="img"]').getAttribute('aria-label');
  ok(/€365 left ?last day of December/.test(await aloud(last)) && /about €360 a day left/.test(spoken), `last day: the chart speaks of what today can still take (${spoken})`);
  await at('2027-01-01');
  ends.push(await mark());
  await at('2026-12-15');
  const middle = await mark();
  ok(ends.flatMap((x) => x.slice(0, 2)).every((x) => x >= 0) && middle[2] <= 1, `"Today" stays under the chart on the first and the last day, and right under its dot in between (${JSON.stringify([...ends, middle])})`);
  await at('2027-01-01');
  ok(await turn.p.getByText('Nothing spent yet this month.').count() === 1 && await turn.p.getByText('Nothing spent that month.').count() === 0, 'first day: a month that has just begun is this month, not that one');
  await turn.p.getByTestId('budget-lines').getByRole('button', { name: /^Groceries:/ }).tap();
  const line = turn.p.getByRole('dialog', { name: 'Groceries' });
  await line.getByRole('button', { name: 'Add a cost to Groceries' }).waitFor();
  ok(await line.getByText('Nothing spent yet this month.').count() === 1, 'and so says a line with nothing on it');
  await turn.p.waitForTimeout(500);
  await line.getByRole('button', { name: /^November/ }).tap();
  ok(await line.getByText(/^Nothing spent/).count() === 0, 'until a month with costs is opened');
  ok(!turn.errors.length, `turn of the month: no page errors ${turn.errors.join(' | ')}`);
  await turn.ctx.close();
}

// ---------- with Pro: five figures on the narrowest phone ----------
async function bigMoney(b) {
  const { ctx, p, errors, home } = await open(b, { lang: 'pl', viewport: { width: 320, height: 640 }, change: `
    const czk = (x, ...keys) => { for (const k of keys) x[k] *= 25; };
    d.expenses.forEach((e) => { e.currency = 'CZK'; czk(e, 'totalMinor'); e.shares.forEach((x) => czk(x, 'amountMinor')); });
    d.budgets.forEach((x) => { x.currency = 'CZK'; czk(x, 'monthlyMinor'); x.categories.forEach((c) => czk(c, 'plannedMinor')); });` });
  // How far an amount written on a chart is inside it, left and right.
  const room = (label, chart) => p.evaluate(([l, c]) => { const a = document.querySelector(l).getBoundingClientRect(), r = document.querySelector(c).getBoundingClientRect(); return [Math.round(a.left - r.left), Math.round(r.right - a.right)]; }, [label, chart]);
  const seen = [];
  for (const day of ['01', '03', '15', '24', '29', '31']) {
    await p.clock.setFixedTime(new Date(`2026-12-${day}T10:00:00+01:00`));
    await p.goto(`${B}/app/budget?space=${home}`);
    await p.getByTestId('budget-hero').waitFor();
    seen.push([day, ...await room('.budget-pace-note', '.budget-pace')]);
  }
  ok(seen.every(([, l, r]) => l >= 0 && r >= 0), `the running total is written inside its chart on any day (${JSON.stringify(seen)})`);
  const bars = p.getByTestId('budget-months').locator('.month-bar'), written = [];
  for (let i = 0; i < await bars.count(); i++) {
    await bars.nth(i).tap();
    await p.waitForFunction((n) => document.querySelectorAll('.month-bar')[n].querySelector('.month-bar-amount'), i);
    written.push(await room('.month-bar-amount', '.month-bars'));
  }
  ok(written.length > 1 && written.every(([l, r]) => l >= 0 && r >= 0), `and so is each month's amount above its bar (${JSON.stringify(written)})`);
  ok(!errors.length, `big amounts: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- a desktop window ----------
async function sideBySide(b) {
  const { ctx, p, errors, home } = await open(b, { viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false });
  await p.goto(`${B}/app/budget?space=${home}`);
  await p.getByTestId('budget-days').waitFor();
  // Two by two in the page's own order (WCW-227).
  const [lines, goals, months, days, people, costs] = await p.evaluate(() => ['lines', 'goals', 'months', 'days', 'people', 'costs'].map((n) => {
    const part = document.querySelector(`.budget-part-${n}`); const card = part.children[1].getBoundingClientRect(); // what stands under its heading
    const middle = (e) => { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(); return Math.round(q.top + q.height / 2); };
    return { left: Math.round(card.left), heads: [...part.querySelectorAll('h2, .section-action')].map(middle), card: Math.round(card.top) };
  }));
  const level = (l, r) => l.left < r.left && l.card === r.card && [...l.heads, ...r.heads].every((y) => Math.abs(y - l.heads[0]) <= 1);
  ok(level(lines, goals) && level(months, days) && level(people, costs), `desktop: two columns, headings and cards side by side start on one line (${JSON.stringify([lines, goals, months, days, people, costs])})`);
  ok(!errors.length, `desktop: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- 320 px, every language ----------
async function narrow(b, lang, pro) {
  const { ctx, p, errors, home } = await open(b, { lang, viewport: { width: 320, height: 640 } });
  const tag = `${lang} 320 px`;
  await p.goto(`${B}/app/budget?space=${home}`);
  await p.getByTestId(pro ? 'budget-lines' : 'budget-locked').waitFor();
  await p.waitForTimeout(500);
  const read = await p.evaluate(() => {
    const cut = [...document.querySelectorAll('main .astryx-text, main h1, main h2')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('.sr-only, .roll')).map((e) => e.textContent);
    const over = [];
    // Words side by side in a row must not run into each other.
    for (const row of document.querySelectorAll('main .budget-line-top, main .budget-recent-row, main .section-head-main')) {
      const kids = [...(row.matches('.section-head-main') ? row.parentElement : row).children].map((k) => k.getBoundingClientRect()).filter((r) => r.width);
      kids.forEach((a, i) => kids.slice(i + 1).forEach((c) => { if (a.right > c.left + 1 && c.right > a.left + 1 && a.bottom > c.top + 1 && c.bottom > a.top + 1) over.push(row.textContent); }));
    }
    // A heading that leaves room for its link keeps it beside it.
    const wide = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };
    const apart = [...document.querySelectorAll('main .section-action')].filter((a) => { const h = a.previousElementSibling; return a.getBoundingClientRect().top >= h.getBoundingClientRect().bottom && wide(h) + a.offsetWidth + 8 <= a.parentElement.clientWidth; }).map((a) => a.parentElement.textContent);
    // Months are written small in Czech, Polish, Ukrainian and Bulgarian, but nothing that stands at the start of a line is.
    const small = [...document.querySelectorAll('main h1, main h2, .budget-turn [aria-live="polite"]')].map((e) => e.textContent.trim()).filter((t) => t && t[0] !== t[0].toLocaleUpperCase());
    return { cut, over, apart, small, wide: document.documentElement.scrollWidth - innerWidth };
  });
  ok(!read.cut.length && !read.over.length && read.wide <= 0, `${tag}: the Budget page holds all its words (${[...read.cut, ...read.over].join(' | ')})`);
  ok(!read.apart.length && !read.small.length, `${tag}: headings start with a capital and keep their link beside them (${[...read.small, ...read.apart].join(' | ')})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/budget-320-${lang}${pro ? '-pro' : ''}.png`, fullPage: true });

  // Design gate (2026-12-16): Balances say they count every month, so they don't read as a clash with
  // the budget's "this month"; expense rows wrap at 320 px in every language.
  await p.goto(B + '/app');
  await p.locator('section[aria-labelledby="bal-h"] li').first().waitFor(); // reading straight after the page load raced and found none
  if (lang === 'en') ok(await p.getByText('Everything not settled yet, from any month.').count() === 1, 'Today: Balances say they count every month');
  const names = await p.locator('section[aria-labelledby="bal-h"] li').evaluateAll((lis) => lis.map((li) => { const t = li.querySelector('.astryx-text'); const lh = parseFloat(getComputedStyle(t).lineHeight); return [t.textContent, t.getBoundingClientRect().height <= lh * 1.5]; }));
  ok(names.length > 0 && names.every(([, one]) => one), `${tag}: settle-up names stay whole on one line (${names.map(([n]) => n).join(', ')})`);
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  await p.locator('li', { hasText: /·/ }).filter({ has: p.locator('.astryx-text') }).first().waitFor();
  const cut = await p.evaluate(() => [...document.querySelectorAll('main li .astryx-text')].filter((t) => /·.*·/.test(t.textContent) && (t.scrollWidth > t.clientWidth + 1 || getComputedStyle(t).textOverflow === 'ellipsis' && getComputedStyle(t).whiteSpace === 'nowrap')).map((t) => t.textContent));
  ok(cut.length === 0, `${tag}: expense details wrap, none cut off (${cut.join(' | ')})`);
  if (lang === 'en') ok(await p.getByText('Everything not settled yet, from any month.').count() >= 1, 'Money tab: Balances say they count every month');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/money-320-${lang}.png`, fullPage: true });
  ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- the parts that need no budget ----------
async function setupAsksNothing(b) {
  // A budget is offered after the first kept plan (e2e/kept.cjs), not while setting up (funnel brief 2026-12-19).
  const p = await (await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' })).newPage();
  await p.goto(B + '/app');
  await p.getByLabel('What should we call you?').fill('Pat');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('button', { name: /^Skip, I/ }).click();
  await p.getByRole('heading', { name: 'Who is it for?' }).waitFor();
  await p.getByRole('radio', { name: 'Couple' }).check({ force: true });
  ok(await p.getByRole('button', { name: /share each month/ }).count() === 0 && await p.getByRole('textbox', { name: /Amount/ }).count() === 0, 'setup asks no money questions');
  await p.context().close();
}

async function orderAndReminder(b) {
  const { ctx, p, errors, home } = await open(b);
  // Group order: by what each had, delivery shared by the people who ordered.
  await p.goto(B + '/app/add?type=expense');
  await p.getByRole('textbox', { name: 'What for' }).fill('Pizza night');
  await p.getByRole('button', { name: 'Home' }).first().click().catch(() => {});
  await p.getByRole('button', { name: 'By what each had' }).click();
  await p.getByRole('textbox', { name: 'You had' }).fill('12');
  await p.getByRole('textbox', { name: 'Jamie had' }).fill('9,50');
  await p.getByRole('textbox', { name: /Delivery, tip/ }).fill('3');
  ok(await p.getByText('You €13.50 · Jamie €11').count() === 1, 'each part with the shared delivery shows live');
  await p.getByRole('textbox', { name: /Bill total/ }).fill('26');
  await p.getByRole('button', { name: 'Share the other €1.50 too' }).click();
  ok(await p.getByRole('textbox', { name: /Delivery, tip/ }).inputValue() === '4.5', 'what is left of the bill goes under shared');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/wcw-077-order-split.png`, fullPage: true });
  await p.getByRole('button', { name: 'Add €26' }).click();
  await p.getByText(/by what each had/).first().waitFor();
  const pizza = (await data(p)).expenses.find((e) => e.title === 'Pizza night' && e.totalMinor === 2600);
  ok(pizza && pizza.shares.map((x) => x.amountMinor).join(',') === '1425,1175', `saved shares add up to the bill (${pizza && JSON.stringify(pizza.shares)})`);

  // Reminder: a plain message through your own chat. Never a payment.
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  await p.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
  await p.getByRole('button', { name: 'Remind' }).first().click();
  await p.getByText(/copied/).first().waitFor();
  const said = await p.evaluate(() => navigator.clipboard.readText());
  ok(/^Home: your part comes to €[\d,.]+ \(latest: Pizza night\)\. Mark it paid in WeCanWhen/.test(said), `reminder text is ready to paste (${said})`);
  ok(!errors.length, `order and reminder: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  const look = await open(b);
  const pro = await look.p.getByTestId('budget-glance').count() === 1;
  await look.ctx.close();
  console.log(pro ? '· this build has Pro on (NEXT_PUBLIC_PRO_PREVIEW)' : '· this build is Free');
  if (pro) {
    await page(b, {}, 'phone');
    await page(b, { colorScheme: 'dark', reducedMotion: 'reduce' }, 'phone-dark-calm');
    await editing(b, false);
    await editing(b, true);
    await starting(b);
    await otherDays(b);
    await bigMoney(b);
    await sideBySide(b);
  } else {
    await free(b);
    await orderAndReminder(b);
    await setupAsksNothing(b);
  }
  await Promise.all(LANGS.map((lang) => narrow(b, lang, pro)));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
