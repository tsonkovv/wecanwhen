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
    await card.getByRole('button', { name: 'Edit budget' }).click();
    await card.getByRole('textbox', { name: /Monthly budget/ }).fill('1500');
    ok(await card.getByText(/€35 over budget/).count() === 1, 'typing a new budget updates the card live, before saving');
    await card.getByRole('button', { name: 'Save budget' }).click();
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).budgets[0].monthlyMinor);
    ok(saved === 150000, 'saved budget is €1,500 in minor units');
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/wcw-077-budget-today.png` });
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
