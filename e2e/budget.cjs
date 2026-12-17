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
  // WCW-113: count digit rolls (transitions on the rolling strips) from the first paint.
  const countRolls = () => { window.__rolls = 0; document.addEventListener('transitionrun', (e) => { if (e.target.classList?.contains('roll-col')) { window.__rolls++; (window.__rollProps ||= []).push(e.propertyName + e.pseudoElement); (window.__rollWhat ||= []).push(e.target.closest('.roll')?.textContent + '@' + (e.target.closest('[data-widget]')?.getAttribute('data-widget') || e.target.closest('.budget-cat,.budget-board') ?.className)); } }); };
  await ctx.addInitScript(countRolls);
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
    // WCW-089: one figure up top, the month as days, who paid what, the lines.
    ok(await card.getByRole('heading', { name: /€\d+ a day/ }).count() === 1, 'the headline is what you can still spend a day');
    ok(await card.getByText(/rent and bills aside\. €365 of the €1,900 month left overall\./).count() === 1, 'it says what the day figure leaves out, and what is open in all');
    // WCW-150: the month as a running total against the day-to-day plan, with where the pace ends it.
    const chart = card.locator('.budget-pace[role="img"]');
    ok(await chart.count() === 1 && /€500 for day-to-day spent so far/.test(await chart.getAttribute('aria-label')), 'the chart says its basis: day-to-day spend against the day-to-day plan');
    ok(await card.getByText('€500 for day-to-day').count() === 1 && await chart.getByText('€140 so far').count() === 1, 'today\'s total is on the chart, the plan line in the key (rent and bills stay off it)');
    ok(await card.getByText(/at this pace$/).count() === 1 && await chart.locator('.budget-pace-ahead').count() === 1, 'the pace on to the month\'s end is drawn and labelled');
    ok(await card.getByRole('button', { name: 'Add cost' }).count() === 1, 'Add cost says what it does');
    ok(await card.getByText('Today', { exact: true }).count() === 1, 'today is named under the chart');
    const tug = card.locator('.budget-tug[role="img"]');
    ok(await tug.count() === 1 && /You €1,200, Jamie €335/.test(await tug.getAttribute('aria-label')), 'two people: who paid what, as one bar between them');
    ok(await card.getByText(/Jamie is €432\.50 behind on this month’s costs\. Jamie paid €135 less than usual\./).count() === 1, 'one basis: fair share of what was spent, plus the usual month');
    const where = card.getByRole('list', { name: 'Where it goes this month' });
    ok(await where.getByRole('listitem').count() === 4 && await where.getByText(/\/ €200/).count() >= 1, 'each line shows spent of planned (energy under Bills)');
    // WCW-150: notes say what the numbers mean; a line adds to itself; the latest costs open to change.
    const notes = card.getByRole('list', { name: 'Worth knowing' });
    ok(await notes.getByRole('listitem').count() >= 1 && await notes.getByRole('listitem').count() <= 2, 'one or two notes under the chart, the pace not repeated');
    ok(await notes.getByText(/Still to pay this month: bills/).count() === 0 && await notes.getByText(/At this pace/).count() === 0, 'a bill paid nearly in full is not "still to pay"');
    const recent = card.getByRole('list', { name: 'Latest costs' });
    ok(await recent.getByRole('listitem').count() === 3 && /^Change Groceries, €140/.test(await recent.getByRole('button').first().getAttribute('aria-label')), 'the three latest costs, newest first');
    await where.getByRole('button', { name: /^Add a cost to Groceries/ }).click();
    const addSheet = p.getByRole('dialog').last();
    await addSheet.waitFor();
    ok(await addSheet.getByRole('textbox').first().inputValue() === 'Groceries', 'tapping a line starts a cost already named after it');
    await p.waitForTimeout(400);
    ok(await addSheet.getByRole('textbox', { name: 'Amount' }).evaluate((e) => e === document.activeElement), 'and the amount is ready to type');
    await p.keyboard.press('Escape');
    await addSheet.waitFor({ state: 'hidden' });
    await recent.getByRole('button').nth(1).click();
    const editSheet = p.getByRole('dialog').last();
    await editSheet.waitFor();
    ok(await editSheet.getByRole('button', { name: /^Save €195/ }).count() === 1, 'tapping a latest cost opens it to change');
    await p.keyboard.press('Escape');
    await editSheet.waitFor({ state: 'hidden' });
    // Earlier months: the arrow shows last month as it ended, read-only.
    await card.getByRole('button', { name: 'Earlier month' }).click();
    ok(await card.getByRole('heading', { name: /under budget|over$/ }).count() === 1 && await card.getByText(/spent of a €1,900 budget\./).count() === 1, 'last month: how it ended against the budget');
    ok(await card.getByRole('button', { name: 'Edit budget' }).count() === 0 && await card.getByRole('button', { name: 'Add cost' }).count() === 0, 'a past month is read-only');
    await card.getByRole('button', { name: 'Later month' }).click();
    ok(await card.getByRole('heading', { name: /a day$/ }).count() === 1, 'and back to this month');
    await p.waitForTimeout(700);
    await p.evaluate(() => { window.__rolls = 0; window.__rollWhat = []; window.__rollProps = []; }); // switching months rolls the figures on purpose
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/wcw-089-card-filled.png` });
    await card.getByRole('button', { name: 'Edit budget' }).click();
    const sheet = p.getByRole('dialog', { name: 'Monthly budget' });
    await sheet.waitFor();
    const amounts = sheet.getByRole('textbox', { name: /Amount/ });
    ok(await amounts.count() === 4, 'the sheet lists the four lines with their amounts');
    await sheet.getByRole('button', { name: 'Kids' }).click();
    ok(await amounts.last().inputValue() === '' && await amounts.last().getAttribute('inputmode') === 'decimal', 'a new line starts empty, with the number keypad');
    await sheet.getByRole('button', { name: 'Remove Kids' }).click();
    await amounts.first().fill('1100');
    ok(await sheet.getByText('€1,800').count() >= 1 && await sheet.getByText(/Your part €900/).count() === 1, 'the total and your part follow the typing');
    await sheet.getByRole('button', { name: 'Fun' }).click();
    ok(await amounts.count() === 5, 'an Add chip adds a line');
    await amounts.last().fill('50');
    await sheet.getByRole('button', { name: 'Remove Eating out' }).click();
    ok(await sheet.getByText('€1,750').count() >= 1, 'removing a line takes it out of the total');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/wcw-089-sheet.png` });
    ok(await p.evaluate(() => window.__rolls) === 0, `money figures do not roll on first paint (${await p.evaluate(() => [...new Set(window.__rollWhat || [])].join(' | '))})`);
    const dayBefore = await card.locator('h3').textContent();
    await sheet.getByRole('button', { name: 'Save budget' }).click();
    await sheet.waitFor({ state: 'hidden' });
    ok(await card.getByText(/€215 of the €1,750 month left overall/).count() === 1, 'the card shows the saved budget');
    const dayAfter = await card.locator('h3').textContent();
    ok(dayBefore !== dayAfter && /^€\d+ a day$/.test(dayAfter), `the headline reads as plain text, once (${dayBefore} → ${dayAfter})`);
    const rolled = await p.evaluate(() => window.__rollProps || []);
    ok(rolled.length > 0 && rolled.every((x) => x === 'transform::before'), `a changed figure rolls its digits, and only the strip moves (${rolled.length} ${dayBefore} → ${dayAfter})`);
    // Reduced motion: the same change just swaps the number.
    {
      const rc = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', reducedMotion: 'reduce' });
      await rc.addInitScript(countRolls);
      const r = await rc.newPage();
      await r.goto(B + '/app');
      await r.getByRole('button', { name: /demo data/i }).click();
      const rcard = r.locator('.today-widget[data-widget="budget"]');
      await rcard.getByRole('button', { name: 'Edit budget' }).click();
      const rs = r.getByRole('dialog', { name: 'Monthly budget' });
      await rs.getByRole('textbox', { name: /Amount/ }).first().fill('1100');
      await rs.getByRole('button', { name: 'Save budget' }).click();
      await rs.waitFor({ state: 'hidden' });
      ok(await rcard.getByText(/€1,800 month left overall/).count() === 1, 'reduced motion: the figure changed');
      ok(await r.evaluate(() => window.__rolls) === 0, `reduced motion: digits swap, nothing rolls (${await r.evaluate(() => (window.__rollProps || []).join())})`);
      await rc.close();
    }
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
    await q.getByLabel('Your partner').fill('Robin');
    await q.getByRole('button', { name: /share each month \(optional\)/ }).click();
    const amounts = q.getByRole('textbox', { name: /Amount/ });
    ok(await amounts.count() === 4, 'a couple starts with rent, bills, groceries and eating out');
    await amounts.nth(0).fill('9 500');
    await amounts.nth(2).fill('4000');
    ok(await q.getByText(/13,500/).count() >= 1 && await q.getByText(/Your part .*6,750/).count() === 1, 'the total and your half show as you type');
    if (SHOTS) await q.screenshot({ path: `${SHOTS}/wcw-082-setup.png`, fullPage: true });
    await q.getByRole('button', { name: /^Create/ }).click();
    await q.waitForSelector('main .today-widget');
    const st = await q.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
    const couple = st.spaces.find((x) => x.kind === 'couple');
    const bud = st.budgets.find((x) => x.spaceId === couple.id);
    const fresh = q.locator('.today-widget[data-widget="budget"]');
    if (await fresh.getByRole('button', { name: 'Edit budget' }).count()) {
      ok(await fresh.getByText(/days left of a .*13,500 month, rent aside\./).count() === 1, 'empty month: the day figure and the month, no repeated zeros');
      ok(await fresh.locator('.budget-tug').count() === 0, 'nothing spent yet: no scoreboard to show');
      if (SHOTS) await fresh.screenshot({ path: `${SHOTS}/wcw-089-card-empty.png` });
    }
    ok(bud && bud.monthlyMinor === 1350000 && bud.categories.length === 2, `the answer is saved as the couple's budget, empty lines dropped (${JSON.stringify(bud)})`);
    await c2.close();
  }

  // Design gate (2026-12-16): Balances say they count every month, so they don't read as a clash
  // with the budget card's "this month"; expense rows wrap at 320 px in every language.
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
    const lc = await quiet(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 }, locale: 'en-GB' });
    const l = await lc.newPage();
    await l.goto(B + '/app');
    await l.getByRole('button', { name: /demo data/i }).click();
    await l.waitForSelector('main .today-widget');
    if (lang === 'en') ok(await l.getByText('Everything not settled yet, from any month.').count() === 1, 'Today: Balances say they count every month');
    const home = await l.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((x) => x.kind !== 'personal' && x.kind !== 'couple' || x.name === 'Home').id);
    await l.evaluate((lang) => { const pr = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...pr, language: lang })); }, lang);
    await l.goto(B + '/app');
    // Wait for the balances to be drawn: reading them straight after the page load raced and found none.
    await l.locator('section[aria-labelledby="bal-h"] li').first().waitFor();
    const names = await l.locator('section[aria-labelledby="bal-h"] li').evaluateAll((lis) => lis.map((li) => { const t = li.querySelector('.astryx-text'); const lh = parseFloat(getComputedStyle(t).lineHeight); return [t.textContent, t.getBoundingClientRect().height <= lh * 1.5]; }));
    ok(names.length > 0 && names.every(([, one]) => one), `${lang} 320 px: settle-up names stay whole on one line (${names.map(([n]) => n).join(', ')})`);
    await l.goto(`${B}/app/space?id=${home}&tab=money`);
    const rows = l.locator('li', { hasText: /·/ }).filter({ has: l.locator('.astryx-text') });
    await rows.first().waitFor();
    const cut = await l.evaluate(() => [...document.querySelectorAll('main li .astryx-text')].filter((t) => /·.*·/.test(t.textContent) && (t.scrollWidth > t.clientWidth + 1 || getComputedStyle(t).textOverflow === 'ellipsis' && getComputedStyle(t).whiteSpace === 'nowrap')).map((t) => t.textContent));
    ok(cut.length === 0, `${lang} 320 px: expense details wrap, none cut off (${cut.join(' | ')})`);
    if (lang === 'en') ok(await l.getByText('Everything not settled yet, from any month.').count() >= 1, 'Money tab: Balances say they count every month');
    if (SHOTS) await l.screenshot({ path: `${SHOTS}/money-320-${lang}.png`, fullPage: true });
    await lc.close();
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
