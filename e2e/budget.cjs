// Shared money (WCW-077): the monthly budget card on Today and Expenses (Pro per
// space, WCW-D76: free builds show what it is and change nothing), a group order
// split by what each person had with delivery shared, and the pay-back reminder.
// With a NEXT_PUBLIC_PRO_PREVIEW=1 build the budget is edited live as well.
//   BASE_URL=http://localhost:3000 node e2e/budget.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');

  // The household Today has the budget card; demo data has Home's budget set.
  const card = p.locator('.today-widget[data-widget="budget"]');
  ok(await card.count() === 1, 'Monthly budget card is on a household Today');
  const pro = await card.getByRole('button', { name: 'Edit budget' }).count() === 1;
  if (!pro) {
    ok(await card.getByText('One budget for the month').isVisible(), 'without Pro the card says what the budget does');
    ok(await card.getByRole('link').count() === 0 && await card.getByText('Part of Pro').count() === 1, 'the locked card stays quiet: a lock hint, no Pro button of its own');
    const prompt = p.locator('[data-testid="today-pro"]');
    ok(await prompt.count() === 1, 'Today has one combined Pro prompt');
    ok(/\/app\/pro\?space=/.test(await prompt.getByRole('link').first().getAttribute('href')), 'and it links to Pro for that space');
  } else {
    ok(await card.getByText(/€1,535/).count() >= 1, 'spent this month shows (€1,535)');
    ok(await card.getByText(/€365 left/).count() === 1, 'what is left shows');
    ok(await card.getByText(/€195 · \+€45/).count() === 1, 'energy above the usual is called out');
    ok(await card.getByText(/€432\.50 to even/).count() === 1, 'scoreboard: who is behind their fair share');
    // WCW-082: the month split by category, a bar and a meter per line.
    const bar = card.locator('.budget-split[role="img"]');
    ok(await bar.count() === 1 && /Rent €1,200/.test(await bar.getAttribute('aria-label')), 'one split bar names each category for screen readers');
    ok(await bar.locator('.budget-seg').count() === 3, 'three categories have spend this month (rent, bills, groceries)');
    const where = card.getByRole('list', { name: 'Where it went this month' });
    ok(await where.getByText('Bills', { exact: true }).count() === 1 && await where.getByText(/of €200/).count() >= 1, 'energy counts under Bills, against its €200');
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/wcw-082-budget-categories.png` });
    await card.getByRole('button', { name: 'Edit budget' }).click();
    const amounts = card.getByRole('textbox', { name: /Amount/ });
    ok(await amounts.count() === 4, 'the editor lists the four lines with their amounts');
    await amounts.first().fill('1100');
    ok(await card.getByText(/€265 left/).count() === 1, 'changing a line updates the card live, before saving');
    ok(await card.getByText(/€1,800 a month · your part about €900/).count() === 1, 'the total and your part follow the lines');
    await card.getByRole('button', { name: 'Fun' }).click();
    await amounts.last().fill('50');
    ok(await amounts.count() === 5, 'a preset chip adds a line');
    await card.getByRole('button', { name: 'Remove Eating out' }).click();
    ok(await card.getByText(/€1,750 a month/).count() === 1, 'removing a line takes it out of the total');
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/wcw-082-budget-editing.png` });
    await card.getByRole('button', { name: 'Save budget' }).click();
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).budgets[0]);
    ok(saved.monthlyMinor === 175000 && saved.categories.map((c) => c.name).join() === 'Rent,Bills,Groceries,Fun', `saved budget is the sum of its lines (${JSON.stringify(saved.categories.map((c) => [c.name, c.plannedMinor]))})`);
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/wcw-077-budget-today.png` });
  }

  // Setup (WCW-082): a new couple can say what they share each month, or skip it.
  {
    const c2 = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
    const q = await c2.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(B + '/app');
    await q.getByLabel('What should we call you?').fill('Pat');
    await q.getByRole('button', { name: '25–34' }).click();
    await q.getByRole('button', { name: 'Continue' }).click();
    await q.getByRole('radio', { name: 'Weekdays, daytime' }).click({ force: true });
    await q.getByRole('heading', { name: 'Who is it for?' }).waitFor();
    await q.getByRole('radio', { name: 'Couple' }).check({ force: true });
    await q.getByRole('button', { name: /share each month \(optional\)/ }).click();
    const amounts = q.getByRole('textbox', { name: /Amount/ });
    ok(await amounts.count() === 4, 'a couple starts with rent, bills, groceries and eating out');
    await amounts.nth(0).fill('9 500');
    await amounts.nth(2).fill('4000');
    ok(await q.getByText(/13,500(\.00)? a month · your part about .*6,750/).count() === 1, 'the total and your half show as you type');
    if (SHOTS) await q.screenshot({ path: `${SHOTS}/wcw-082-setup.png`, fullPage: true });
    await q.getByRole('button', { name: /^Create/ }).click();
    await q.waitForSelector('main .today-widget');
    const st = await q.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
    const couple = st.spaces.find((x) => x.kind === 'couple');
    const bud = st.budgets.find((x) => x.spaceId === couple.id);
    ok(bud && bud.monthlyMinor === 1350000 && bud.categories.length === 2, `the answer is saved as the couple's budget, empty lines dropped (${JSON.stringify(bud)})`);
    await c2.close();
  }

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
  const pizza = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).expenses.find((e) => e.title === 'Pizza night' && e.totalMinor === 2600));
  ok(pizza && pizza.shares.map((x) => x.amountMinor).join(',') === '1425,1175', `saved shares add up to the bill (${pizza && JSON.stringify(pizza.shares)})`);

  // Reminder: a plain message through your own chat. Never a payment.
  const home = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((x) => x.name === 'Home').id);
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  await p.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
  await p.getByRole('button', { name: 'Remind' }).first().click();
  await p.getByText(/copied/).first().waitFor();
  const text = await p.evaluate(() => navigator.clipboard.readText());
  ok(/^Home: your part comes to €[\d,.]+ \(latest: Pizza night\)\. Mark it paid in WeCanWhen/.test(text), `reminder text is ready to paste (${text})`);

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
